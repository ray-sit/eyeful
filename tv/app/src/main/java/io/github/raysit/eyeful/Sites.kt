package io.github.raysit.eyeful

import java.net.URLEncoder

private val EVERYWHERE = listOf(
  Star("https://www.youtube.com/", "YouTube"),
  Star("https://www.twitch.tv/", "Twitch"),
  Star("https://www.netflix.com/", "Netflix"),
  Star("https://www.primevideo.com/", "Prime Video"),
  Star("https://www.disneyplus.com/", "Disney+"),
  Star("https://www.hbomax.com/", "HBO Max"),
  Star("https://watch.plex.tv/", "Plex"),
  Star("https://www.paramountplus.com/", "Paramount+"),
  Star("https://tubitv.com/", "Tubi"),
  Star("https://www.crunchyroll.com/", "Crunchyroll"),
)

private val AUSTRALIA = listOf(
  Star("https://iview.abc.net.au/", "ABC iview"),
  Star("https://www.sbs.com.au/ondemand/", "SBS On Demand"),
  Star("https://www.9now.com.au/", "9Now"),
  Star("https://7plus.com.au/", "7plus"),
  Star("https://10.com.au/live", "10"),
  Star("https://www.stan.com.au/", "Stan"),
  Star("https://kayosports.com.au/", "Kayo Sports"),
)

/** Where people watch shows in this country: to start from, without typing. */
fun popularIn(country: String) = if (country == "AU") EVERYWHERE.take(3) + AUSTRALIA + EVERYWHERE.drop(3) else EVERYWHERE

/** The start screen has the first of those, as many as fit, and in the settings you choose others. */
fun usualIn(country: String) = popularIn(country).take(7).map { it.url }.toSet()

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
  val sites = grid.panes.map { pane -> (EVERYWHERE + AUSTRALIA).find { isSameSite(it.url, pane.url) }?.title ?: hostOf(pane.url).let { host -> if (host[0].isDigit()) host else host.substringBefore('.').replaceFirstChar(Char::uppercase) } }.distinct()
  val name = sites.take(3).joinToString(" + ") + if (sites.size > 3) " + ${sites.size - 3} more" else ""
  return generateSequence(1) { it + 1 }.map { if (it == 1) name else "$name $it" }.first { library.group(it) == null }
}
