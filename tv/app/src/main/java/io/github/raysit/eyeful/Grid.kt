package io.github.raysit.eyeful

import org.json.JSONArray
import org.json.JSONObject
import java.net.URI

data class Pane(val id: Int, val url: String, val title: String = "", val muted: Boolean = true, val phone: Boolean = false)

/** What is on the TV. It never changes: every command returns a new one. */
data class Grid(
  val panes: List<Pane> = emptyList(),
  val layout: Layout = Layout.AUTO,
  val before: Layout = Layout.AUTO, // the layout to go back to from Single
  val activeId: Int = 0, // the pane that the TV remote is on
  val largeId: Int = 0, // the large one in Focus
  val nextId: Int = 1,
) {
  val active get() = pane(activeId)
  fun pane(id: Int) = panes.find { it.id == id }
  fun cells(width: Int, height: Int) =
    arrange(layout, panes.size, width, height, panes.indexOf(active), panes.indexOfFirst { it.id == largeId })

  fun add(url: String, phone: Boolean = false): Grid {
    if (!isWebUrl(url) || panes.size >= MAX_PANES) return this
    val pane = Pane(nextId, url, muted = panes.any { !it.muted }, phone = phone)
    return copy(panes = panes + pane, activeId = pane.id, largeId = pane(largeId)?.id ?: pane.id, nextId = nextId + 1)
  }

  /** Adds a page that somebody wants to watch now: it comes into view, and only it has sound. */
  fun addAndWatch(url: String): Grid {
    val next = add(url)
    return if (next === this) this else next.watch(next.activeId).hearOnly(next.activeId)
  }

  fun close(id: Int): Grid {
    val at = panes.indexOfFirst { it.id == id }
    if (at < 0) return this
    val left = panes - panes[at]
    val next = (left.getOrNull(at) ?: left.lastOrNull())?.id ?: 0
    return copy(panes = left, activeId = if (activeId == id) next else activeId, largeId = if (largeId == id) next else largeId)
  }

  fun change(id: Int, how: (Pane) -> Pane) = copy(panes = panes.map { if (it.id == id) how(it) else it })
  fun open(id: Int, url: String) = if (isWebUrl(url)) change(id) { it.copy(url = url, title = "") } else this
  fun togglePhone(id: Int) = change(id) { it.copy(phone = !it.phone) }
  fun toggleMute(id: Int) = change(id) { it.copy(muted = !it.muted) }
  fun hearOnly(id: Int) = if (pane(id) == null) this else copy(panes = panes.map { it.copy(muted = it.id != id) })

  /** Moves the TV remote to a pane. In Single that pane comes into view. */
  fun select(id: Int): Grid {
    if (pane(id) == null) return this
    return (if (layout == Layout.SINGLE) soundTo(activeId, id) else this).copy(activeId = id)
  }

  /** Makes a pane the one to watch: the large one in Focus, the visible one in Single. */
  fun watch(id: Int): Grid {
    if (pane(id) == null) return this
    return (if (layout == Layout.FOCUS) soundTo(largeId, id).copy(largeId = id) else this).select(id)
  }

  /** Like changing channels: the next pane becomes the one to watch, and after the last comes the first. */
  fun flick(by: Int): Grid {
    val at = panes.indexOfFirst { it.id == if (layout == Layout.FOCUS) largeId else activeId }
    return if (at < 0) this else watch(panes[(at + by).mod(panes.size)].id)
  }

  /** The sound follows the pane you watch. Other panes keep theirs, and so does this one if it had none. */
  private fun soundTo(from: Int, to: Int): Grid {
    if (from == to || pane(from)?.muted != false) return this
    return change(from) { it.copy(muted = true) }.change(to) { it.copy(muted = false) }
  }

  /** The same panes with other numbers, so that they are not taken for ones that were here before. */
  fun renumber(from: Int): Grid {
    val ids = panes.withIndex().associate { (i, pane) -> pane.id to from + i }
    return copy(panes = panes.map { it.copy(id = ids.getValue(it.id)) }, activeId = ids[activeId] ?: 0, largeId = ids[largeId] ?: 0, nextId = from + panes.size)
  }

  fun use(value: Layout) = copy(
    layout = value,
    before = if (layout == Layout.SINGLE) before else layout,
    largeId = if (value == Layout.FOCUS) activeId else largeId,
  )

  fun move(id: Int, to: Int): Grid {
    val pane = pane(id) ?: return this
    val others = panes - pane
    return copy(panes = others.toMutableList().apply { add(to.coerceIn(0, others.size), pane) })
  }

  /** What the OK button does: the pane fills the TV, and you hear it. Other panes keep their sound if this one had it too. */
  fun ok(): Grid = when {
    panes.size < 2 -> hearOnly(activeId) // it fills the TV already
    layout == Layout.SINGLE -> use(before)
    layout == Layout.FOCUS && activeId != largeId -> watch(activeId)
    else -> (if (active?.muted == true) hearOnly(activeId) else this).use(Layout.SINGLE)
  }

  /** A command from the phone. Returns null if it is not about the grid. */
  fun command(c: JSONObject): Grid? {
    val id = c.optInt("id")
    return when (c.optString("do")) {
      "add" -> if (c.optBoolean("hear")) addAndWatch(c.optString("url")) else add(c.optString("url"), c.optBoolean("phone")).let { if (it !== this && c.has("to")) it.move(it.activeId, c.optInt("to")) else it }
      "open" -> open(id, c.optString("url"))
      "close" -> close(id)
      "watch" -> watch(id)
      "select" -> select(id)
      "flick" -> flick(c.optInt("by"))
      "mute" -> toggleMute(id)
      "phone" -> togglePhone(id)
      "hearOnly" -> hearOnly(id)
      "move" -> move(id, c.optInt("to"))
      "layout" -> Layout.entries.find { it.name.equals(c.optString("value"), true) }?.let(::use) ?: this
      else -> null
    }
  }

  fun save(): String = JSONObject()
    .put("layout", layout.name)
    .put("active", panes.indexOf(active))
    .put("large", panes.indexOfFirst { it.id == largeId })
    .put("panes", JSONArray(panes.map { JSONObject().put("url", it.url).put("title", it.title).put("muted", it.muted).put("phone", it.phone) }))
    .toString()

  companion object {
    const val MAX_PANES = 9

    /** Reads what `save` returned. Anything unusable is left out. */
    fun read(text: String?): Grid = try {
      val saved = JSONObject(text ?: "{}")
      val list = saved.optJSONArray("panes") ?: JSONArray()
      val panes = (0 until list.length()).mapNotNull { list.optJSONObject(it) }.filter { isWebUrl(it.optString("url")) }.take(MAX_PANES)
        .mapIndexed { i, p -> Pane(i + 1, p.optString("url"), p.optString("title"), p.optBoolean("muted", true), p.optBoolean("phone")) }
      val at = { name: String -> (panes.getOrNull(saved.optInt(name)) ?: panes.firstOrNull())?.id ?: 0 }
      Grid(
        panes, Layout.entries.find { it.name == saved.optString("layout") } ?: Layout.AUTO,
        activeId = at("active"), largeId = at("large"), nextId = panes.size + 1,
      )
    } catch (_: org.json.JSONException) {
      Grid()
    }
  }
}

/** Whether two pages belong to the same site, such as www.bbc.co.uk and news.bbc.co.uk. */
fun isSameSite(a: String, b: String) = siteOf(a) != null && siteOf(a) == siteOf(b)

private fun siteOf(url: String): String? {
  val host = try { URI(url.substringBefore('#').substringBefore('?')).host?.lowercase() } catch (_: java.net.URISyntaxException) { null } ?: return null
  val parts = host.split('.')
  if (parts.size < 3 || parts.all { it.toIntOrNull() != null }) return host
  val isTwoPartEnding = parts.last().length == 2 && parts[parts.size - 2].length <= 3 // co.uk, com.au
  return parts.takeLast(if (isTwoPartEnding) 3 else 2).joinToString(".")
}

/** A search page exists to send you elsewhere. */
fun isSearch(url: String) = siteOf(url)?.substringBefore('.') in setOf("google", "bing", "duckduckgo")

fun isWebUrl(text: String): Boolean = try {
  URI(text.substringBefore('#').substringBefore('?')).let { it.scheme?.lowercase() in setOf("http", "https") && !it.rawAuthority.isNullOrEmpty() }
} catch (_: java.net.URISyntaxException) {
  false
}
