package io.github.raysit.eyeful

import java.net.URLEncoder

/** To start from, without typing. The start screen has the first two, and in the settings you choose others. */
val POPULAR = listOf(
  Star("https://www.youtube.com/", "YouTube"),
  Star("https://www.twitch.tv/", "Twitch"),
  Star("https://kick.com/", "Kick"),
  Star("https://vimeo.com/watch", "Vimeo"),
  Star("https://www.dailymotion.com/", "Dailymotion"),
  Star("https://plus.nasa.gov/", "NASA+"),
  Star("https://archive.org/details/movies", "Internet Archive"),
)

val USUAL = POPULAR.take(2).map { it.url }.toSet()

private val LOCAL = Regex("^(localhost|\\d{1,3}(\\.\\d{1,3}){3})(:\\d+)?([/?#]\\S*)?$", RegexOption.IGNORE_CASE)
private val DOMAIN = Regex("^[^\\s/?#:@]+\\.[^\\s/?#:@.]{2,}(:\\d+)?([/?#]\\S*)?$")

/** Turns what was typed into a URL: a web address if it looks like one, else a search. The same as address.js. */
fun toUrl(input: String): String? {
  val text = input.trim()
  return when {
    text.isEmpty() -> null
    text.startsWith("http://", true) || text.startsWith("https://", true) -> text.takeIf(::isWebUrl)
    LOCAL.matches(text) -> "http://$text"
    DOMAIN.matches(text) && isWebUrl("https://$text") -> "https://$text"
    else -> null
  } ?: if (text.isEmpty()) null else "https://www.google.com/search?q=" + URLEncoder.encode(text, "UTF-8").replace("+", "%20")
}

/** A name for a group that nothing else has, such as "YouTube + Twitch". */
fun nameFor(grid: Grid, library: Library): String {
  val sites = grid.panes.map { pane -> POPULAR.find { isSameSite(it.url, pane.url) }?.title ?: hostOf(pane.url).let { host -> if (host[0].isDigit()) host else host.substringBefore('.').replaceFirstChar(Char::uppercase) } }.distinct()
  val name = sites.take(3).joinToString(" + ") + if (sites.size > 3) " + ${sites.size - 3} more" else ""
  return generateSequence(1) { it + 1 }.map { if (it == 1) name else "$name $it" }.first { library.group(it) == null }
}
