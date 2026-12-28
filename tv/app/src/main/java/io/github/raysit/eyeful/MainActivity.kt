package io.github.raysit.eyeful

import android.app.Activity
import android.app.ActivityManager
import android.graphics.Bitmap
import android.graphics.Color
import android.graphics.drawable.GradientDrawable
import android.net.ConnectivityManager
import android.net.LinkProperties
import android.net.Network
import android.net.NetworkRequest
import android.os.Build
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.os.SystemClock
import android.text.InputType
import android.util.Base64
import android.util.TypedValue
import android.view.KeyEvent
import android.view.PixelCopy
import android.view.View
import android.view.WindowManager
import android.view.inputmethod.EditorInfo
import android.view.inputmethod.InputMethodManager
import android.widget.EditText
import android.widget.FrameLayout
import android.window.OnBackInvokedDispatcher
import java.io.ByteArrayOutputStream
import java.net.Inet4Address
import java.net.NetworkInterface
import java.security.SecureRandom
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit
import androidx.webkit.ProfileStore
import androidx.webkit.WebViewFeature
import org.json.JSONArray
import org.json.JSONObject

class MainActivity : Activity(), PaneView.Listener {
  private val main = Handler(Looper.getMainLooper())
  private val store by lazy { getSharedPreferences("eyeful", MODE_PRIVATE) }
  private lateinit var root: FrameLayout
  private lateinit var overlay: Overlay
  private var grid = Grid()
  private var library = Library()
  private var libraryBefore: Library? = null // for Undo
  private var gridBefore: Grid? = null // the panes that a group replaced
  private var groupOpenedAt = 0L
  /** What the TV remote is on: the pages, tiles to choose from, or the menu. */
  private enum class Screen { PAGES, TILES, MENU }
  private var screen = Screen.PAGES
  private var tile = 0 // the selected one
  private var choice = "" // the selected line of the menu
  /** What the menu shows: everything, more for the active pane, the settings, in there the sites to suggest, or a star or group of the start screen. */
  private enum class Part { ALL, PANE, SETTINGS, SITES, KEPT }
  private var part = Part.ALL
  private var kept = "" to {} // the star or group that OK was held on, and what removes it
  private var isHolding = false // OK is down on one of those
  private var isPrivate = false
  private var gridOutside = Grid() // what comes back after private mode
  private var privateProfile = ""
  private var typing: EditText? = null
  private var isPointing = false // the arrows move a pointer over the page
  private var isPointingByItself = false
  private var addedId = 0 // a pane that was added with the TV remote, and may need the pointer
  private var addedAt = 0L
  private var addedLooks = 0
  private val views = mutableMapOf<Int, PaneView>()
  private var server: RemoteServer? = null
  private var crashedAt = 0L
  private var mayOpenPages = false
  private var isCleaned = false // of what private mode left

  // What the phone sees. It asks from other threads, and waits here for news.
  private val news = Object()
  private var version = 0L
  private var state = JSONObject()

  private val measuring = object : Runnable {
    override fun run() {
      for (pane in grid.panes) views[pane.id]?.takeIf { it.visibility == View.VISIBLE }?.measure(::publish)
      pointAtAdded()
      main.postDelayed(this, 2000)
    }
  }

  /** The address can change while the code is on the screen, for example when the TV has just been turned on. */
  private val network = object : ConnectivityManager.NetworkCallback() {
    override fun onAvailable(network: Network) { main.post { views.values.filter { it.problem != null }.forEach { it.reload() } } }
    override fun onLinkPropertiesChanged(network: Network, properties: LinkProperties) = refresh()
    override fun onLost(network: Network) = refresh()
    private fun refresh() { main.post { if (hasRemote) this@MainActivity.refresh() } }
  }

  override fun onCreate(saved: Bundle?) {
    super.onCreate(saved)
    window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
    @Suppress("DEPRECATION") // works on every version this app supports
    window.decorView.systemUiVisibility = View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY or View.SYSTEM_UI_FLAG_FULLSCREEN or View.SYSTEM_UI_FLAG_HIDE_NAVIGATION or
      View.SYSTEM_UI_FLAG_LAYOUT_STABLE or View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN or View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION
    root = FrameLayout(this)
    overlay = Overlay(this)
    root.addView(overlay, FrameLayout.LayoutParams.MATCH_PARENT, FrameLayout.LayoutParams.MATCH_PARENT)
    setContentView(root)
    if (SYSTEM_BACK) onBackInvokedDispatcher.registerOnBackInvokedCallback(OnBackInvokedDispatcher.PRIORITY_DEFAULT, ::goBack)
    library = Library.read(store.getString("library", null))
    val start = store.getString("start", LAST)
    grid = when {
      start == LAST || saved != null -> Grid.read(store.getString("grid", null)) // also after Android stopped it for lack of memory
      else -> library.group(start!!)?.grid ?: Grid()
    }
    root.addOnLayoutChangeListener { _, l, t, r, b, ol, ot, or, ob -> if (r - l != or - ol || b - t != ob - ot) root.post(::render) }
  }

  override fun onStart() {
    super.onStart()
    startServer()
    if (isAlwaysPrivate) setPrivate(true)
    refresh()
    views.values.forEach { it.resume() }
    getSystemService(ConnectivityManager::class.java).registerNetworkCallback(NetworkRequest.Builder().build(), network)
    main.post(measuring)
    main.postDelayed(openPages, 3000) // in case something else, such as a message of the TV, has the focus
  }

  /** Starting the browser takes seconds on a slow TV. Android closes an app that doesn't take the focus within five, so that goes first. */
  override fun onWindowFocusChanged(hasFocus: Boolean) {
    super.onWindowFocusChanged(hasFocus)
    if (hasFocus) main.post(openPages) else held.clear()
  }
  private val openPages = Runnable {
    if (store.getBoolean("hadPrivate", false) && !isCleaned) removePrivateProfiles()
    isCleaned = true
    mayOpenPages = true
    render()
    refresh()
  }

  override fun onStop() {
    main.removeCallbacks(measuring)
    main.removeCallbacks(openPages)
    mayOpenPages = false
    getSystemService(ConnectivityManager::class.java).unregisterNetworkCallback(network)
    stopServer()
    views.values.forEach { it.pause() }
    if (isPrivate) setPrivate(false) else keepGrid()
    super.onStop()
  }

  override fun onDestroy() {
    main.removeCallbacksAndMessages(null)
    views.values.forEach { it.destroy() }
    views.clear()
    super.onDestroy()
  }

  // ---------- the grid on the screen ----------

  private fun change(next: Grid) {
    if (next == grid) return
    val moved = next.activeId != grid.activeId || next.layout != grid.layout || next.largeId != grid.largeId || next.panes.map { it.muted } != grid.panes.map { it.muted }
    if (next.activeId != grid.activeId) stopPointing()
    val wasEmpty = grid.panes.isEmpty()
    grid = next
    if (wasEmpty && next.panes.isNotEmpty()) go(Screen.PAGES) // from the start screen
    render()
    if (moved) outlineActive()
    refresh()
    keepGrid()
  }

  private fun keepGrid() {
    if (!isPrivate) store.edit().putString("grid", grid.save()).apply()
  }

  private fun render() {
    if (root.width == 0) return
    for (id in views.keys - grid.panes.map { it.id }.toSet()) views.remove(id)?.let { root.removeView(it); it.destroy() }
    val cells = grid.cells(root.width, root.height)
    // One new page at a time, so that the TV can answer in between: first the active one, then what is on the screen.
    val missing = grid.panes.filter { it.id !in views }
    val next = missing.find { it.id == grid.activeId } ?: missing.find { cells[grid.panes.indexOf(it)] != null } ?: missing.firstOrNull()
    if (next != null && mayOpenPages) {
      views[next.id] = PaneView(this, this, if (isPrivate) privateProfile else null).also { root.addView(it, root.indexOfChild(overlay)) }
      main.removeCallbacks(openPages)
      if (missing.size > 1) main.postDelayed(openPages, 500)
    }
    grid.panes.forEachIndexed { i, pane ->
      val view = views[pane.id] ?: return@forEachIndexed
      val cell = cells[i]
      view.visibility = if (cell == null) View.INVISIBLE else View.VISIBLE
      if (cell != null) {
        view.layoutParams = FrameLayout.LayoutParams(cell.width, cell.height).apply { leftMargin = cell.x; topMargin = cell.y }
      }
      view.mute(pane.muted)
      view.mayFill = store.getBoolean("fill", true)
      view.show(pane.url, pane.phone)
    }
    if (isPointing) root.post { if (isPointing) showPointer() } // the pane may have another place now
    publish()
  }

  private fun activeCell() = grid.cells(root.width, root.height).getOrNull(grid.panes.indexOf(grid.active))

  private fun outlineActive() {
    val pane = grid.active ?: return overlay.outline(null, null)
    overlay.outline(activeCell(), Overlay.Label(grid.panes.indexOf(pane) + 1, nameOf(pane), !pane.muted))
  }

  override fun onPage(view: PaneView, url: String, title: String) {
    val id = views.entries.find { it.value === view }?.key ?: return
    val pane = grid.pane(id) ?: return
    val name = clean(title)
    if (pane.url != url || pane.title != name) change(grid.change(id) { it.copy(url = url, title = name) })
  }

  override fun onNews() {
    if (isPointingByItself && views[grid.activeId]?.isFilled == true) stopPointing() // it had a video after all
    if (isPointing && screen == Screen.PAGES && views[grid.activeId]?.asks != null) go(Screen.MENU)
    refresh()
    publish()
  }

  /** The pages share one process, so if the TV runs out of memory they all stop. */
  override fun onCrash() {
    main.removeCallbacks(rebuild)
    main.post(rebuild)
  }
  private val rebuild = Runnable {
    views.values.forEach { root.removeView(it); it.destroy() }
    views.clear()
    val now = SystemClock.elapsedRealtime()
    val isAgain = crashedAt > 0 && now - crashedAt < 120_000
    crashedAt = now
    overlay.say(if (isAgain && grid.panes.size > 1) "The TV ran out of memory twice, so the last pane was closed." else "The TV ran out of memory, so the pages were opened again.")
    if (isAgain && grid.panes.size > 1) grid = grid.close(grid.panes.last().id)
    render()
  }

  // ---------- the TV remote ----------

  override fun dispatchKeyEvent(event: KeyEvent): Boolean {
    val arrow = ARROWS[event.keyCode]
    if (typing != null) {
      if (event.keyCode != KeyEvent.KEYCODE_BACK || SYSTEM_BACK) return super.dispatchKeyEvent(event)
      if (event.action == KeyEvent.ACTION_DOWN) stopTyping()
      return true
    }
    val isOurs = arrow != null || event.keyCode in setOf(KeyEvent.KEYCODE_DPAD_CENTER, KeyEvent.KEYCODE_ENTER, KeyEvent.KEYCODE_MENU, KeyEvent.KEYCODE_BACK, KeyEvent.KEYCODE_MEDIA_PLAY_PAUSE)
    if (!isOurs) return super.dispatchKeyEvent(event)
    if (SYSTEM_BACK && event.keyCode == KeyEvent.KEYCODE_BACK) return super.dispatchKeyEvent(event)
    if (arrow != null && isPointing && screen == Screen.PAGES) {
      steer(arrow, event)
      return true
    }
    val isOk = event.keyCode == KeyEvent.KEYCODE_DPAD_CENTER || event.keyCode == KeyEvent.KEYCODE_ENTER
    if (isHolding && isOk && (event.action == KeyEvent.ACTION_UP || event.repeatCount > 0)) {
      isHolding = false
      if (event.action == KeyEvent.ACTION_UP) useTiles(null) else go(Screen.MENU, Part.KEPT)
      return true
    }
    if (event.action != KeyEvent.ACTION_DOWN) return true
    if (event.repeatCount > 0 && arrow == null) return true
    isHolding = isOk && screen == Screen.TILES && holdTile()
    if (isHolding) return true
    when {
      event.keyCode == KeyEvent.KEYCODE_BACK -> goBack()
      event.keyCode == KeyEvent.KEYCODE_MENU -> if (grid.panes.isNotEmpty()) go(if (screen == Screen.MENU) Screen.PAGES else Screen.MENU)
      event.keyCode == KeyEvent.KEYCODE_MEDIA_PLAY_PAUSE -> views[grid.activeId]?.playPause()
      screen == Screen.TILES -> useTiles(arrow)
      screen == Screen.MENU -> useMenu(arrow)
      arrow != null -> step(arrow.first, arrow.second)
      isPointing -> views[grid.activeId]?.tap()
      views[grid.activeId]?.problem != null -> { views[grid.activeId]?.reload(); publish() }
      else -> change(grid.ok())
    }
    return true
  }

  private fun step(dx: Int, dy: Int) {
    val at = grid.panes.indexOf(grid.active)
    val to = if (grid.layout == Layout.SINGLE) (at + dx + dy).mod(maxOf(1, grid.panes.size)) else neighbour(grid.cells(root.width, root.height), at, dx, dy)
    if (to != null && to != at) change(grid.select(grid.panes[to].id)) else outlineActive()
  }

  private fun goBack() = when {
    typing != null -> stopTyping()
    screen == Screen.TILES -> if (grid.panes.isEmpty()) finish() else go(Screen.MENU)
    screen == Screen.MENU && part == Part.SITES -> openSettings()
    screen == Screen.MENU && part == Part.KEPT -> go(Screen.TILES)
    screen == Screen.MENU && part != Part.ALL -> go(if (grid.panes.isEmpty()) Screen.TILES else Screen.MENU)
    screen == Screen.MENU -> go(Screen.PAGES)
    isPointing -> { stopPointing(); overlay.say("Press Back for the menu") }
    grid.layout == Layout.SINGLE && grid.panes.size > 1 -> change(grid.use(grid.before))
    else -> go(Screen.MENU)
  }

  // ---------- the start screen and the menu ----------

  private fun go(to: Screen, of: Part = Part.ALL) {
    stopTyping()
    if (to != Screen.PAGES) addedId = 0
    if (to != screen || of != part) {
      code = if (to == Screen.PAGES || of != Part.ALL || !hasRemote) null else code ?: newCode()
      tile = 0
      choice = if (to != screen) "" else if (part == Part.PANE) MORE else if (part == Part.SITES) SITES else if (part == Part.SETTINGS && of == Part.ALL) SETTINGS else "" // back where you were
    }
    part = of
    screen = to
    held.clear()
    if (to == Screen.MENU && of != Part.SETTINGS) outlineActive()
    refresh()
  }

  /** Draws the start screen or the menu again, with what has changed. */
  private fun refresh() {
    if (grid.panes.isEmpty()) {
      isPointing = false
      if (screen != Screen.TILES && part !in setOf(Part.SETTINGS, Part.SITES, Part.KEPT)) return go(Screen.TILES)
    }
    val link = if (code == null) null else homeAddress()?.let { "http://$it:${server?.port}/#${key()}" }
    val number = code ?: ""
    overlay.show(when (screen) {
      Screen.PAGES -> null
      Screen.TILES -> {
        val sections = tiles()
        tile = tile.coerceIn(0, sections.sumOf { it.second.size } - 1)
        Overlay.Scene(link, number, isFull = grid.panes.isEmpty(), selected = tile, isPrivate = isPrivate, hasCode = hasRemote, columns = columns,
          sections = sections.map { (name, tiles) -> Overlay.Section(name, tiles.map { it.first }) })
      }
      Screen.MENU -> {
        val lines = menu()
        val at = lines.indexOfFirst { !it.row.isHeading && it.row.text == choice }.takeIf { it >= 0 } ?: lines.indexOfFirst { !it.row.isHeading }
        choice = lines[at].row.text
        Overlay.Scene(link, number, rows = lines.map { it.row }, selected = at, isFull = grid.panes.isEmpty(), isPrivate = isPrivate, hasCode = part == Part.ALL && hasRemote)
      }
    })
  }

  /** Every section with its tiles, and what each of them does. */
  private fun tiles(): List<Pair<String, List<Pair<Overlay.Tile, () -> Unit>>>> {
    val shown = popular.filter { site -> site.url in suggested && library.stars.none { it.url == site.url } }
    fun sites(list: List<Star>, isKept: Boolean = false) = list.map { Overlay.Tile(it.title, hostOf(it.url), isKept) to { addHere(it.url) } }
    val type = Overlay.Tile("Search or type an address", "With the keyboard of the TV") to ::startTyping
    return listOf(
      (if (grid.panes.isEmpty()) "Groups" else "Groups (replace what is open)") to library.groups.map { Overlay.Tile(it.name, detailOf(it), isKept = true) to { openGroup(it) } },
      "Starred" to sites(library.stars, isKept = true),
      "Add a site" to listOf(type) + sites(shown),
      "More" to if (grid.panes.isNotEmpty()) emptyList() else listOfNotNull(
        Overlay.Tile("Settings", "What opens first, phones") to ::openSettings,
        if (!mayOpenPages || !canBePrivate) null else if (isPrivate) Overlay.Tile("End private mode", "Your other panes come back") to { setPrivate(false) }
        else Overlay.Tile("Private mode", "Leaves no history or sign-ins") to { setPrivate(true) },
      ),
    ).filter { it.second.isNotEmpty() }
  }

  /** Remembers the selected star or group. Groups come first, then the stars. */
  private fun holdTile(): Boolean {
    val group = library.groups.getOrNull(tile)
    val star = library.stars.getOrNull(tile - library.groups.size)
    kept = when {
      group != null -> group.name to { keep(library.copy(groups = library.groups - group)) }
      star != null -> star.title to { keep(library.copy(stars = library.stars - star)) }
      else -> return false
    }
    return true
  }

  private val columns get() = if (grid.panes.isEmpty() && !hasRemote) 3 else 2 // where the code would be is room for more

  private fun useTiles(arrow: Pair<Int, Int>?) {
    val sections = tiles()
    if (arrow == null) return sections.flatMap { it.second }[tile].second()
    tile = stepTiles(sections.map { it.second.size }, columns, tile, arrow.first, arrow.second)
    refresh()
  }

  /** A line of the menu. The left and right arrows turn its value, and OK turns it too if it does nothing else. */
  private class Line(val row: Overlay.Row, val turn: ((Int) -> Unit)? = null, val act: () -> Unit = { turn?.invoke(1) })

  private fun menu(): List<Line> {
    if (part == Part.SETTINGS) return settings()
    if (part == Part.SITES) return suggestions()
    if (part == Part.KEPT) {
      val (name, remove) = kept
      return listOf(
        Line(Overlay.Row(name, isHeading = true)),
        Line(Overlay.Row("Keep")) { go(Screen.TILES) },
        Line(Overlay.Row("Remove from the start screen")) { remove(); go(Screen.TILES); overlay.say("Removed $name") },
      )
    }
    val pane = grid.active ?: return emptyList()
    val view = views[pane.id]
    val at = grid.panes.indexOf(pane)
    fun line(text: String, act: () -> Unit) = Line(Overlay.Row(text), act = act)
    fun turned(text: String, value: String, turn: (Int) -> Unit) = Line(Overlay.Row(text, value), turn)
    fun heading(text: String) = Line(Overlay.Row(text, isHeading = true))
    view?.asks?.let { url ->
      return listOf(
        heading("This page wants to open another site"),
        line("Stay here") { view.answer(false); go(Screen.PAGES); publish() },
        line("Open ${hostOf(url)}") { view.answer(true); go(Screen.PAGES); publish() },
      )
    }
    if (part == Part.PANE) return buildList {
      add(heading("${at + 1}  ${nameOf(pane)}"))
      if (view?.canGoBack == true) add(line("Page back") { view.back(); go(Screen.PAGES) })
      val isStarred = library.stars.any { it.url == pane.url }
      add(line(if (isStarred) "Remove the star" else "Star this page") {
        val next = if (isStarred) library.copy(stars = library.stars.filter { it.url != pane.url }) else library.star(pane.url, nameOf(pane))
        overlay.say(if (next == library) "There is no room for another star" else if (isStarred) "Star removed" else "Starred: it is on the start screen now")
        keep(next)
        go(Screen.PAGES)
      })
      if (grid.panes.size > 1) add(turned("Move", "${at + 1} of ${grid.panes.size}") { by -> change(grid.move(pane.id, (at + by).mod(grid.panes.size))) })
      add(heading(""))
      add(line("Done", ::goBack))
    }
    return buildList {
      if (gridBefore?.panes?.isNotEmpty() == true && SystemClock.elapsedRealtime() - groupOpenedAt < 600_000) add(line("Bring back the previous panes", ::undoOpen))
      add(heading("${at + 1}  ${nameOf(pane)}"))
      add(line("Use this page") { startPointing() })
      if (view != null && (view.isFilled || (view.video?.optInt("height") ?: 0) > 0)) {
        add(line(if (view.isFilled) "Show the whole page" else "Fill with the video") { view.choose(!view.isFilled); go(Screen.PAGES); publish() })
      }
      add(turned("Sound", if (pane.muted) "Off" else "On") { change(grid.toggleMute(pane.id)) })
      add(line("Close this pane") { go(Screen.PAGES); change(grid.close(pane.id)) })
      add(line(MORE) { go(Screen.MENU, Part.PANE) })
      add(heading(""))
      if (grid.panes.size < Grid.MAX_PANES) add(line("Add a site") { go(Screen.TILES) })
      if (grid.panes.size > 1) add(turned("Layout", grid.layout.name.lowercase().replaceFirstChar(Char::uppercase)) { by ->
        change(grid.use(Layout.entries[(grid.layout.ordinal + by).mod(Layout.entries.size)]))
      })
      add(line("Save as a group") {
        val name = nameFor(grid, library)
        val next = library.saveGroup(name, grid)
        overlay.say(if (next == library) "There is no room for another group" else "Saved as $name")
        keep(next)
        go(Screen.PAGES)
      })
      add(heading(""))
      add(line(SETTINGS, ::openSettings))
      if (canBePrivate) add(line(if (isPrivate) "End private mode" else "Private mode") { setPrivate(!isPrivate) })
      add(line("Leave Eyeful", ::finish))
    }
  }

  // ---------- settings ----------

  private fun openSettings() = go(Screen.MENU, Part.SETTINGS)

  private fun settings(): List<Line> {
    fun turned(text: String, value: String, turn: (Int) -> Unit) = Line(Overlay.Row(text, value), { by -> turn(by); refresh() })
    fun switch(text: String, name: String, standard: Boolean, changed: () -> Unit = {}) = store.getBoolean(name, standard).let { on ->
      turned(text, if (on) "On" else "Off") { store.edit().putBoolean(name, !on).apply(); changed() }
    }
    val starts = listOf(LAST, NOTHING) + library.groups.map { it.name }
    val start = starts.indexOfFirst { it.equals(store.getString("start", LAST), true) }.let { if (it < 0) 1 else it } // its group is gone
    return listOfNotNull(
      Line(Overlay.Row("Settings", isHeading = true)),
      turned("When Eyeful opens", listOf("Last session", "Start screen").getOrElse(start) { starts[it] }) { by ->
        store.edit().putString("start", starts[(start + by).mod(starts.size)]).apply()
      },
      Line(Overlay.Row(SITES, "${popular.count { it.url in suggested }} of ${popular.size}", turns = false)) { go(Screen.MENU, Part.SITES) },
      switch("Fill panes with the video", "fill", true) { render() },
      if (canBePrivate) switch("Always start in private mode", "private", false) else null,
      switch(REMOTE, "remote", true) {
        if (hasRemote) startServer() else stopServer()
        overlay.say(if (hasRemote) "Phones and computers can connect" else "Only the TV remote works now")
      },
      if (hasRemote) Line(Overlay.Row("Disconnect all phones and computers")) {
        stopServer()
        newKey()
        startServer() // which only knows the key it started with
        overlay.say("They need the code again")
        refresh()
      } else null,
      Line(Overlay.Row("", isHeading = true)),
      Line(Overlay.Row("Done"), act = ::goBack),
    )
  }

  private val country get() = resources.configuration.locales[0].country
  private val popular get() = popularIn(country)
  private val suggested: Set<String> get() = store.getStringSet("sites", usualIn(country))!!

  private fun suggestions(): List<Line> = listOf(Line(Overlay.Row("Your starred sites are there too", isHeading = true))) +
    popular.map { site ->
      val isOn = site.url in suggested
      Line(Overlay.Row(site.title, if (isOn) "On" else "Off"), {
        store.edit().putStringSet("sites", if (isOn) suggested - site.url else suggested + site.url).apply()
        refresh()
      })
    } + Line(Overlay.Row("", isHeading = true)) + Line(Overlay.Row("Done"), act = ::goBack)

  // ---------- private mode: its pages have a profile of their own, and nothing about it is written down ----------

  /** Asking loads the browser, which takes a while, so only when a page or the menu needs it anyway. */
  private val canBePrivate by lazy { WebViewFeature.isFeatureSupported(WebViewFeature.MULTI_PROFILE) }
  private val isAlwaysPrivate get() = store.getBoolean("private", false)

  private fun setPrivate(on: Boolean) {
    if (on == isPrivate) return
    stopPointing()
    if (!on) views.values.firstOrNull()?.clearCache()
    views.values.forEach { root.removeView(it); it.destroy() }
    views.clear()
    gridBefore = null
    libraryBefore = null
    val next = if (on) Grid() else gridOutside
    if (on) {
      gridOutside = grid
      keepGrid()
      privateProfile = PRIVATE + System.currentTimeMillis()
      store.edit().putBoolean("hadPrivate", true).apply()
    } else ProfileStore.getInstance().getProfile(privateProfile)?.run {
      cookieManager.removeAllCookies(null)
      webStorage.deleteAllData()
    }
    isPrivate = on
    getSystemService(ActivityManager::class.java).appTasks.forEach { it.setExcludeFromRecents(on) } // where its picture would be
    grid = next.renumber(grid.nextId)
    go(Screen.PAGES)
    render()
    if (!on) overlay.say("Private mode has ended")
  }

  /** The files of a profile can only be removed before it is used, so what was cleared above goes at the next start. */
  private fun removePrivateProfiles() {
    val profiles = ProfileStore.getInstance()
    val left = profiles.allProfileNames.filter { it.startsWith(PRIVATE) && it != privateProfile }.filterNot { name ->
      try { profiles.deleteProfile(name) } catch (_: IllegalStateException) { false }
    }
    store.edit().putBoolean("hadPrivate", left.isNotEmpty() || isPrivate).apply()
  }

  private fun useMenu(arrow: Pair<Int, Int>?) {
    val lines = menu()
    val at = lines.indexOfFirst { !it.row.isHeading && it.row.text == choice }
    val line = lines.getOrNull(at) ?: return refresh()
    if (arrow == null) return line.act()
    if (arrow.first != 0) return line.turn?.invoke(arrow.first) ?: Unit
    val stops = lines.indices.filter { !lines[it].row.isHeading }
    choice = lines[stops[(stops.indexOf(at) + arrow.second).mod(stops.size)]].row.text
    refresh()
  }

  // ---------- typing with the TV's own keyboard ----------

  private fun startTyping() {
    val unit = root.height / 1080f
    val field = EditText(this).apply {
      hint = "Search or type an address"
      inputType = InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_FLAG_NO_SUGGESTIONS
      imeOptions = EditorInfo.IME_ACTION_GO or EditorInfo.IME_FLAG_NO_EXTRACT_UI
      isSingleLine = true
      setTextColor(Color.WHITE)
      setHintTextColor(0xFFB9BFCA.toInt())
      setTextSize(TypedValue.COMPLEX_UNIT_PX, 40 * unit)
      setPadding((36 * unit).toInt(), 0, (36 * unit).toInt(), 0)
      background = GradientDrawable().apply { setColor(0xFF121419.toInt()); setStroke((5 * unit).toInt(), 0xFF6F9BFF.toInt()); cornerRadius = 18 * unit }
      setOnEditorActionListener { _, action, event ->
        if (action != EditorInfo.IME_ACTION_GO && event?.action != KeyEvent.ACTION_DOWN) return@setOnEditorActionListener false
        toUrl(text.toString())?.let { stopTyping(); addHere(it) }
        true
      }
    }
    typing = field
    window.setSoftInputMode(WindowManager.LayoutParams.SOFT_INPUT_ADJUST_NOTHING) // the pages keep their size
    root.addView(field, FrameLayout.LayoutParams((1150 * unit).toInt(), (110 * unit).toInt()).apply { leftMargin = (90 * unit).toInt(); topMargin = (54 * unit).toInt() })
    field.requestFocus()
    field.post { getSystemService(InputMethodManager::class.java).showSoftInput(field, 0) }
  }

  private fun stopTyping() {
    val field = typing ?: return
    typing = null
    getSystemService(InputMethodManager::class.java).hideSoftInputFromWindow(field.windowToken, 0)
    window.setSoftInputMode(WindowManager.LayoutParams.SOFT_INPUT_ADJUST_UNSPECIFIED)
    root.removeView(field)
  }

  // ---------- a pointer that the arrows move ----------

  private val held = mutableSetOf<Pair<Int, Int>>() // the arrows that are down
  private var heldSince = 0L
  private var movedAt = 0L
  private var past = 0f // the edge, so the page has to scroll

  /** With the TV remote, a page to choose from is of no use without the pointer. One that is there for a video does not need it. */
  private fun addHere(url: String) {
    val last = grid.nextId
    replace(grid.add(url))
    if (grid.activeId != last) return // there was no room
    addedId = last
    addedAt = SystemClock.elapsedRealtime()
    addedLooks = 0
  }

  private fun pointAtAdded() {
    if (addedId == 0) return
    val view = views[addedId]
    if (grid.activeId != addedId || view?.problem != null || view?.asks != null || isPointing) addedId = 0
    else if (view != null && (!view.isLoading || SystemClock.elapsedRealtime() - addedAt > 12_000) && ++addedLooks > 1) { // by then it knows about a video
      addedId = 0
      if (!view.isForOneVideo && !view.isFilled) startPointing(byItself = true)
    }
  }

  private fun startPointing(byItself: Boolean = false) {
    val view = views[grid.activeId] ?: return
    if (view.isFilled) view.choose(false)
    view.centerPointer()
    isPointing = true
    isPointingByItself = byItself
    go(Screen.PAGES)
    showPointer()
    overlay.say("Arrows move, OK clicks, Back stops. Go past the edge to scroll.")
    publish()
  }

  private fun stopPointing() {
    if (!isPointing) return
    isPointing = false
    isPointingByItself = false
    held.clear()
    overlay.stopPointing()
  }

  private fun showPointer() = views[grid.activeId]?.let { overlay.point(it.left + it.pointerX, it.top + it.pointerY, stays = true) }

  private fun steer(arrow: Pair<Int, Int>, event: KeyEvent) {
    if (event.action != KeyEvent.ACTION_DOWN) held -= arrow
    else if (event.repeatCount == 0) {
      if (held.isEmpty()) heldSince = SystemClock.uptimeMillis()
      held += arrow
      push(14f, arrow) // so that a short press moves it a little
      movedAt = SystemClock.uptimeMillis()
      main.removeCallbacks(steering)
      main.postDelayed(steering, 120)
    }
  }

  /** Slow at first, for small buttons, and faster the longer an arrow is down. */
  private val steering = object : Runnable {
    override fun run() {
      if (held.isEmpty() || !isPointing) return
      val now = SystemClock.uptimeMillis()
      val speed = 260 + 1240 * minOf(1f, (now - heldSince) / 1100f)
      for (arrow in held.toList()) push(speed * minOf(60, now - movedAt) / 1000, arrow)
      movedAt = now
      main.postDelayed(this, 16)
    }
  }

  private fun push(distance: Float, arrow: Pair<Int, Int>) {
    val view = views[grid.activeId] ?: return
    val unit = root.height / 1080f
    past += view.pushPointer(arrow.first * distance * unit, arrow.second * distance * unit)
    if (kotlin.math.abs(past) > 60 * unit) {
      view.scroll(if (past > 0) -1f else 1f)
      past = 0f
    }
    showPointer()
  }

  // ---------- what is kept ----------

  private fun openGroup(group: Group) {
    gridBefore = grid
    groupOpenedAt = SystemClock.elapsedRealtime()
    replace(group.grid.renumber(grid.nextId))
  }

  private fun undoOpen() {
    val old = gridBefore ?: return
    gridBefore = null
    replace(old.renumber(grid.nextId))
  }

  private fun replace(next: Grid) {
    change(next)
    if (grid.panes.isNotEmpty() && screen != Screen.PAGES) go(Screen.PAGES)
  }

  private fun keep(next: Library) {
    if (next == library) return publish()
    libraryBefore = library
    library = next
    store.edit().putString("library", library.save()).apply()
    refresh()
    publish()
  }

  // ---------- the phone ----------

  /** Off means that nothing on the network can reach Eyeful. */
  private val hasRemote get() = store.getBoolean("remote", true)

  private fun startServer() {
    if (server != null || !hasRemote) return
    server = RemoteServer(key(), ::asset, ::waitForState, { command -> main.post { obey(command) } }, ::picture, ::pair).apply { start(PORT) }
  }

  private fun stopServer() {
    server?.stop()
    server = null
  }

  /** Whoever has this key may control the TV. It stays the same, so a phone does not have to scan again. */
  private fun key(): String = store.getString("key", null) ?: newKey()
  private fun newKey(): String {
    val bytes = ByteArray(16).also { SecureRandom().nextBytes(it) }
    return Base64.encodeToString(bytes, Base64.URL_SAFE or Base64.NO_PADDING or Base64.NO_WRAP).also { store.edit().putString("key", it).apply() }
  }

  /** A computer cannot scan the QR code, so there you type this. It only works while it is on the screen. */
  @Volatile private var code: String? = null
  private fun pair(given: String): String? = key().takeIf { code != null && given.filter(Char::isDigit) == code }

  private fun newCode() = "%06d".format(SecureRandom().nextInt(1_000_000))

  /** The TV's address in the home network, and not that of a VPN. */
  private fun homeAddress(): String? = NetworkInterface.getNetworkInterfaces()?.toList().orEmpty()
    .filter { it.isUp && !it.isLoopback && !it.isPointToPoint }
    .sortedBy { if (it.name.startsWith("eth")) 0 else if (it.name.startsWith("wlan")) 1 else 2 }
    .flatMap { it.inetAddresses.toList() }
    .firstOrNull { it is Inet4Address && it.isSiteLocalAddress }?.hostAddress

  private fun asset(name: String) = try { assets.open("remote/$name").use { it.readBytes() } } catch (_: java.io.IOException) { null }

  /** What is on the TV now, small. Protected video stays black. */
  private var lastPicture: ByteArray? = null
  private var pictureAt = 0L
  private val pictures = Any()
  private fun picture(): ByteArray? = synchronized(pictures) {
    if (SystemClock.elapsedRealtime() - pictureAt < 200) return lastPicture // several people are looking
    val bitmap = Bitmap.createBitmap(960, 540, Bitmap.Config.ARGB_8888)
    val done = CountDownLatch(1)
    var result = PixelCopy.ERROR_UNKNOWN
    try {
      PixelCopy.request(window, bitmap, { result = it; done.countDown() }, main)
    } catch (_: IllegalArgumentException) { // nothing on the screen yet
      return null
    }
    if (!done.await(3, TimeUnit.SECONDS) || result != PixelCopy.SUCCESS) return null
    lastPicture = ByteArrayOutputStream().also { bitmap.compress(Bitmap.CompressFormat.JPEG, 60, it) }.toByteArray()
    bitmap.recycle()
    pictureAt = SystemClock.elapsedRealtime()
    lastPicture
  }

  private fun publish() {
    // In thousandths of the TV, whose shape decides how Auto divides it.
    val width = maxOf(1, root.width)
    val height = maxOf(1, root.height)
    val cells = grid.cells(width, height)
    val next = JSONObject()
      .put("layout", grid.layout.name.lowercase())
      .put("active", grid.activeId)
      .put("large", grid.largeId)
      .put("max", Grid.MAX_PANES)
      .put("private", isPrivate)
      .put("panes", JSONArray(grid.panes.mapIndexed { i, pane ->
        val view = views[pane.id]
        JSONObject().put("id", pane.id).put("url", pane.url).put("title", pane.title).put("muted", pane.muted)
          .put("phone", pane.phone).put("loading", view?.isLoading ?: true).put("problem", view?.problem ?: JSONObject.NULL)
          .put("filled", view?.isFilled ?: false).put("asks", view?.asks ?: JSONObject.NULL).put("video", view?.video ?: JSONObject.NULL)
          .put("cell", cells[i]?.let { JSONArray(listOf(it.x * 1000 / width, it.y * 1000 / height, it.width * 1000 / width, it.height * 1000 / height)) } ?: JSONObject.NULL)
      }))
    library.describe(next)
    synchronized(news) {
      state = next.put("version", ++version)
      news.notifyAll()
    }
  }

  private fun waitForState(since: Long): String = synchronized(news) {
    val until = SystemClock.elapsedRealtime() + 20_000
    while (since == version) {
      val left = until - SystemClock.elapsedRealtime()
      if (left <= 0) break
      news.wait(left)
    }
    state.toString()
  }

  private fun obey(c: JSONObject) {
    if (isDestroyed || server == null) return // it may have come in just before the end
    grid.command(c)?.let { return replace(it) }
    library.command(c, grid)?.let { return keep(it) }
    when (c.optString("do")) {
      "openGroup" -> return library.group(c.optString("name"))?.let(::openGroup) ?: Unit
      "undoOpen" -> return undoOpen()
      "undoKeep" -> return libraryBefore?.let(::keep) ?: Unit
    }
    val view = views[c.optInt("id")] ?: return
    c.optJSONArray("at")?.let { view.setPointer(it.optDouble(0, 0.0).toFloat(), it.optDouble(1, 0.0).toFloat()) }
    when (c.optString("do")) {
      "allow" -> { view.answer(true); publish() }
      "refuse" -> { view.answer(false); publish() }
      "back" -> view.back()
      "reload" -> { view.reload(); publish() }
      "play" -> view.playPause()
      "fill" -> { view.choose(!view.isFilled); publish() }
      "point" -> {
        if (view.pointerX == 0f && view.pointerY == 0f) view.centerPointer()
        view.movePointer(c.optDouble("x", 0.0).toFloat(), c.optDouble("y", 0.0).toFloat())
      }
      "tap" -> view.tap()
      "scroll" -> view.scroll(c.optDouble("y", 0.0).toFloat().coerceIn(-10f, 10f))
      "type" -> view.type(c.optString("text").take(1000))
      "press" -> KEYS[c.optString("key")]?.let(view::press)
    }
    if (c.optString("do") in setOf("point", "tap", "scroll")) overlay.point(view.left + view.pointerX, view.top + view.pointerY)
  }

  private companion object {
    const val PORT = 8765
    const val LAST = "/last" // no group can be meant by these, as a group has to be there to be chosen
    const val NOTHING = "/nothing"
    const val PRIVATE = "private-"
    const val MORE = "More for this pane"
    const val SETTINGS = "Settings"
    const val SITES = "Suggested sites"
    const val REMOTE = "Phone and computer remote"

    /** From Android 13 the system says when to go back. If the key did it too, one press would count twice. */
    val SYSTEM_BACK = Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU
    val KEYS = mapOf( // the names that browsers use
      "Enter" to KeyEvent.KEYCODE_ENTER, "Backspace" to KeyEvent.KEYCODE_DEL, "Delete" to KeyEvent.KEYCODE_FORWARD_DEL, "Tab" to KeyEvent.KEYCODE_TAB,
      "ArrowLeft" to KeyEvent.KEYCODE_DPAD_LEFT, "ArrowRight" to KeyEvent.KEYCODE_DPAD_RIGHT, "ArrowUp" to KeyEvent.KEYCODE_DPAD_UP, "ArrowDown" to KeyEvent.KEYCODE_DPAD_DOWN,
    )
    val ARROWS = mapOf(
      KeyEvent.KEYCODE_DPAD_LEFT to (-1 to 0), KeyEvent.KEYCODE_DPAD_RIGHT to (1 to 0),
      KeyEvent.KEYCODE_DPAD_UP to (0 to -1), KeyEvent.KEYCODE_DPAD_DOWN to (0 to 1),
    )
  }
}
