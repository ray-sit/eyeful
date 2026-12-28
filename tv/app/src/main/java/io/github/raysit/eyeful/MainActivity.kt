package io.github.raysit.eyeful

import android.app.Activity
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
  private var gridBefore: Grid? = null
  /** What the TV remote is on: the pages, tiles to choose from, or the menu. */
  private enum class Screen { PAGES, TILES, MENU }
  private var screen = Screen.PAGES
  private var tile = 0 // the selected one
  private var choice = "" // the selected line of the menu
  private var typing: EditText? = null
  private var isPointing = false // the arrows move a pointer over the page
  private val views = mutableMapOf<Int, PaneView>()
  private var server: RemoteServer? = null
  private var crashedAt = 0L
  private var mayOpenPages = false

  // What the phone sees. It asks from other threads, and waits here for news.
  private val news = Object()
  private var version = 0L
  private var state = JSONObject()

  private val measuring = object : Runnable {
    override fun run() {
      for (pane in grid.panes) views[pane.id]?.takeIf { it.visibility == View.VISIBLE }?.measure(::publish)
      main.postDelayed(this, 2000)
    }
  }

  /** The address can change while the code is on the screen, for example when the TV has just been turned on. */
  private val network = object : ConnectivityManager.NetworkCallback() {
    override fun onAvailable(network: Network) { main.post { views.values.filter { it.problem != null }.forEach { it.reload() } } }
    override fun onLinkPropertiesChanged(network: Network, properties: LinkProperties) = refresh()
    override fun onLost(network: Network) = refresh()
    private fun refresh() { main.post { if (server != null) this@MainActivity.refresh() } }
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
    grid = Grid.read(store.getString("grid", null))
    library = Library.read(store.getString("library", null))
    root.addOnLayoutChangeListener { _, l, t, r, b, ol, ot, or, ob -> if (r - l != or - ol || b - t != ob - ot) root.post(::render) }
  }

  override fun onStart() {
    super.onStart()
    server = RemoteServer(key(), ::asset, ::waitForState, { command -> main.post { obey(command) } }, ::picture, ::pair).apply { start(PORT) }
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
    mayOpenPages = true
    render()
  }

  override fun onStop() {
    main.removeCallbacks(measuring)
    main.removeCallbacks(openPages)
    mayOpenPages = false
    getSystemService(ConnectivityManager::class.java).unregisterNetworkCallback(network)
    server?.stop()
    server = null
    views.values.forEach { it.pause() }
    store.edit().putString("grid", grid.save()).apply()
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
    if (next.panes.isNotEmpty() && grid.panes.isEmpty()) go(Screen.PAGES)
    grid = next
    render()
    if (moved) outlineActive()
    refresh()
    store.edit().putString("grid", grid.save()).apply()
  }

  private fun render() {
    if (root.width == 0) return
    for (id in views.keys - grid.panes.map { it.id }.toSet()) views.remove(id)?.let { root.removeView(it); it.destroy() }
    val cells = grid.cells(root.width, root.height)
    // One new page at a time, so that the TV can answer in between: first the active one, then what is on the screen.
    val missing = grid.panes.filter { it.id !in views }
    val next = missing.find { it.id == grid.activeId } ?: missing.find { cells[grid.panes.indexOf(it)] != null } ?: missing.firstOrNull()
    if (next != null && mayOpenPages) {
      views[next.id] = PaneView(this, this).also { root.addView(it, root.indexOfChild(overlay)) }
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
    if (event.action != KeyEvent.ACTION_DOWN) return true
    if (event.repeatCount > 0 && arrow == null) return true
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
    screen == Screen.MENU -> go(Screen.PAGES)
    isPointing -> stopPointing()
    grid.layout == Layout.SINGLE -> change(grid.use(grid.before))
    else -> go(Screen.MENU)
  }

  // ---------- the start screen and the menu ----------

  private fun go(to: Screen) {
    stopTyping()
    if (to != screen) {
      code = if (to == Screen.PAGES) null else code ?: newCode()
      tile = 0
      choice = ""
    }
    screen = to
    held.clear()
    if (to == Screen.MENU) outlineActive()
    refresh()
  }

  /** Draws the start screen or the menu again, with what has changed. */
  private fun refresh() {
    if (grid.panes.isEmpty()) {
      isPointing = false
      if (screen != Screen.TILES) return go(Screen.TILES)
    }
    val link = if (screen == Screen.PAGES) null else homeAddress()?.let { "http://$it:${server?.port}/#${key()}" }
    val number = code ?: ""
    overlay.show(when (screen) {
      Screen.PAGES -> null
      Screen.TILES -> {
        val sections = tiles()
        tile = tile.coerceIn(0, sections.sumOf { it.second.size } - 1)
        Overlay.Scene(link, number, "Or choose with the arrows and OK.", isFull = grid.panes.isEmpty(), selected = tile,
          sections = sections.map { (name, tiles) -> Overlay.Section(name, tiles.map { it.first }) })
      }
      Screen.MENU -> {
        val lines = menu()
        val at = lines.indexOfFirst { !it.row.isHeading && it.row.text == choice }.takeIf { it >= 0 } ?: lines.indexOfFirst { !it.row.isHeading }
        choice = lines[at].row.text
        Overlay.Scene(link, number, rows = lines.map { it.row }, selected = at)
      }
    })
  }

  /** Every section with its tiles, and what each of them does. */
  private fun tiles(): List<Pair<String, List<Pair<Overlay.Tile, () -> Unit>>>> {
    val popular = POPULAR.filter { site -> library.stars.none { it.url == site.url } }
    fun sites(list: List<Star>) = list.map { Overlay.Tile(it.title, hostOf(it.url)) to { replace(grid.add(it.url)) } }
    val type = Overlay.Tile("Search or type an address", "With the keyboard of the TV") to ::startTyping
    return listOf(
      "Groups" to library.groups.map { Overlay.Tile(it.name, detailOf(it)) to { openGroup(it) } },
      "Starred" to sites(library.stars),
      "Add a site" to listOf(type) + sites(popular),
    ).filter { it.second.isNotEmpty() }
  }

  private fun useTiles(arrow: Pair<Int, Int>?) {
    val sections = tiles()
    if (arrow == null) return sections.flatMap { it.second }[tile].second()
    tile = stepTiles(sections.map { it.second.size }, Overlay.COLUMNS, tile, arrow.first, arrow.second)
    refresh()
  }

  /** A line of the menu. The left and right arrows turn its value, and OK turns it too if it does nothing else. */
  private class Line(val row: Overlay.Row, val turn: ((Int) -> Unit)? = null, val act: () -> Unit = { turn?.invoke(1) })

  private fun menu(): List<Line> {
    val pane = grid.active ?: return emptyList()
    val view = views[pane.id]
    val at = grid.panes.indexOf(pane)
    fun line(text: String, act: () -> Unit) = Line(Overlay.Row(text), act = act)
    fun turned(text: String, value: String, turn: (Int) -> Unit) = Line(Overlay.Row(text, value), turn)
    fun heading(text: String) = Line(Overlay.Row(text, isHeading = true))
    return buildList {
      view?.asks?.let { url ->
        add(heading("This page wants to open another site"))
        add(line("Stay here") { view.answer(false); go(Screen.PAGES); publish() })
        add(line("Open ${hostOf(url)}") { view.answer(true); go(Screen.PAGES); publish() })
        add(heading(""))
      }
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
      add(heading("${at + 1}  ${nameOf(pane)}"))
      add(line("Use this page", ::startPointing))
      if (view?.canGoBack == true) add(line("Page back") { view.back(); go(Screen.PAGES) })
      if (view != null && (view.isFilled || (view.video?.optInt("height") ?: 0) > 0)) {
        add(line(if (view.isFilled) "Show the whole page" else "Fill with the video") { view.fill(!view.isFilled); go(Screen.PAGES); publish() })
      }
      add(turned("Sound", if (pane.muted) "Off" else "On") { change(grid.toggleMute(pane.id)) })
      val isStarred = library.stars.any { it.url == pane.url }
      add(line(if (isStarred) "Remove the star" else "Star this page") {
        val next = if (isStarred) library.copy(stars = library.stars.filter { it.url != pane.url }) else library.star(pane.url, nameOf(pane))
        overlay.say(if (next == library) "There is no room for another star" else if (isStarred) "Star removed" else "Starred: it is on the start screen now")
        keep(next)
        go(Screen.PAGES)
      })
      if (grid.panes.size > 1) add(turned("Move", "${at + 1} of ${grid.panes.size}") { by -> change(grid.move(pane.id, (at + by).mod(grid.panes.size))) })
      add(line("Close this pane") { go(Screen.PAGES); change(grid.close(pane.id)) })
      add(heading(""))
      add(line("Leave Eyeful", ::finish))
    }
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
        toUrl(text.toString())?.let { stopTyping(); replace(grid.add(it)) }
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

  private fun startPointing() {
    val view = views[grid.activeId] ?: return
    if (view.isFilled) view.fill(false)
    view.centerPointer()
    isPointing = true
    go(Screen.PAGES)
    showPointer()
    overlay.say("The arrows move the pointer, OK clicks, Back stops")
    publish()
  }

  private fun stopPointing() {
    if (!isPointing) return
    isPointing = false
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
    replace(group.grid.renumber(grid.nextId))
  }

  private fun replace(next: Grid) {
    if (next.panes.isNotEmpty()) go(Screen.PAGES)
    change(next)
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
    if (isDestroyed) return
    grid.command(c)?.let { return replace(it) }
    library.command(c, grid)?.let { return keep(it) }
    when (c.optString("do")) {
      "openGroup" -> return library.group(c.optString("name"))?.let(::openGroup) ?: Unit
      "undoOpen" -> return gridBefore?.let { gridBefore = null; replace(it.renumber(grid.nextId)) } ?: Unit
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
      "fill" -> { view.fill(!view.isFilled); publish() }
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
