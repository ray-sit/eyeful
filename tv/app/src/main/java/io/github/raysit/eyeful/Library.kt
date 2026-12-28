package io.github.raysit.eyeful

import org.json.JSONArray
import org.json.JSONException
import org.json.JSONObject

data class Star(val url: String, val title: String)
data class Group(val name: String, val grid: Grid)

/** What the user keeps on the TV: starred sites, and groups of panes with their layout. Like the grid it never changes. */
data class Library(val stars: List<Star> = emptyList(), val groups: List<Group> = emptyList()) {
  fun group(name: String) = groups.find { it.name.equals(name, true) }

  /** Adds a star, or gives the one for this address another name. */
  fun star(url: String, title: String): Library {
    val star = Star(url, clean(title).ifEmpty { hostOf(url) })
    return when {
      !isWebUrl(url) -> this
      stars.any { it.url == url } -> copy(stars = stars.map { if (it.url == url) star else it })
      stars.size >= MAX_STARS -> this
      else -> copy(stars = stars + star)
    }
  }

  /** Keeps these panes under a name, in place of what had that name. */
  fun saveGroup(name: String, grid: Grid): Library {
    val group = Group(clean(name), grid)
    return when {
      group.name.isEmpty() || grid.panes.isEmpty() -> this
      group(group.name) != null -> copy(groups = groups.map { if (it.name.equals(group.name, true)) group else it })
      groups.size >= MAX_GROUPS -> this
      else -> copy(groups = groups + group)
    }
  }

  private fun renameGroup(from: String, to: String): Library {
    val name = clean(to)
    val old = group(from) ?: return this
    if (name.isEmpty() || group(name).let { it != null && it !== old }) return this
    return copy(groups = groups.map { if (it === old) it.copy(name = name) else it })
  }

  /** A command from the phone. Returns null if it is not about what is kept. */
  fun command(c: JSONObject, now: Grid): Library? {
    val (url, name, title) = listOf("url", "name", "title").map(c::optString)
    return when (c.optString("do")) {
      "star" -> star(url, title)
      "unstar" -> copy(stars = stars.filter { it.url != url })
      "moveStar" -> copy(stars = stars.moved(stars.find { it.url == url }, c.optInt("to")))
      "saveGroup" -> saveGroup(name, now)
      "renameGroup" -> renameGroup(name, title)
      "removeGroup" -> copy(groups = groups - setOfNotNull(group(name)))
      "moveGroup" -> copy(groups = groups.moved(group(name), c.optInt("to")))
      else -> null
    }
  }

  fun save(): String = JSONObject()
    .put("stars", JSONArray(stars.map { JSONObject().put("url", it.url).put("title", it.title) }))
    .put("groups", JSONArray(groups.map { JSONObject().put("name", it.name).put("grid", it.grid.save()) }))
    .toString()

  /** For the phone: enough to choose from. */
  fun describe(to: JSONObject): JSONObject = to
    .put("stars", JSONArray(stars.map { JSONObject().put("url", it.url).put("title", it.title) }))
    .put("groups", JSONArray(groups.map { JSONObject().put("name", it.name).put("detail", detailOf(it)) }))

  companion object {
    const val MAX_STARS = 30
    const val MAX_GROUPS = 12

    /** Reads what `save` returned. Anything unusable is left out. */
    fun read(text: String?): Library = try {
      val saved = JSONObject(text ?: "{}")
      fun list(name: String) = saved.optJSONArray(name).let { list -> (0 until (list?.length() ?: 0)).mapNotNull { list?.optJSONObject(it) } }
      val stars = list("stars").fold(Library()) { all, it -> all.star(it.optString("url"), it.optString("title")) }
      list("groups").fold(stars) { all, it -> all.saveGroup(it.optString("name"), Grid.read(it.optString("grid"))) }
    } catch (_: JSONException) {
      Library()
    }
  }
}

private fun <T> List<T>.moved(item: T?, to: Int): List<T> {
  if (item == null) return this
  val others = filter { it !== item }
  return others.toMutableList().apply { add(to.coerceIn(0, others.size), item) }
}

/** Control characters, and those that turn the direction of the text around them. */
private val UNPRINTABLE = Regex("[\\p{Cc}\u202A-\u202E\u2066-\u2069]+")
fun clean(text: String) = text.replace(UNPRINTABLE, " ").trim().take(200)

/** "- YouTube" while it loads becomes "YouTube". */
fun nameOf(pane: Pane) = pane.title.trimStart(' ', '-', '–').ifEmpty { hostOf(pane.url) }

fun hostOf(url: String) = url.substringAfter("://").takeWhile { it !in "/?#" }.substringAfter('@').removePrefix("www.")

/** Such as "3 panes: youtube.com, twitch.tv". */
fun detailOf(group: Group): String {
  val panes = group.grid.panes
  return "${panes.size} ${if (panes.size == 1) "pane" else "panes"}: ${panes.map { hostOf(it.url) }.distinct().joinToString(", ")}"
}

/** Where an arrow key goes in sections of tiles that each start on a new row. */
fun stepTiles(sections: List<Int>, columns: Int, at: Int, dx: Int, dy: Int): Int {
  var first = 0
  val rows = sections.flatMap { size -> (first until first + size).chunked(columns).also { first += size } }
  val row = rows.indexOfFirst { at in it }
  if (row < 0) return 0
  val column = rows[row].indexOf(at)
  if (dx != 0) return rows[row].getOrNull(column + dx) ?: at
  return rows.getOrNull(row + dy)?.let { it[minOf(column, it.lastIndex)] } ?: at
}
