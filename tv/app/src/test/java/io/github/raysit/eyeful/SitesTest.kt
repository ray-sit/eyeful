package io.github.raysit.eyeful

import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

class SitesTest {
  @Test fun addressesAndSearches() {
    for ((typed, url) in listOf(
      "https://youtu.be/abc?t=1" to "https://youtu.be/abc?t=1",
      "  youtube.com/watch?v=1 " to "https://youtube.com/watch?v=1",
      "localhost:3000/x" to "http://localhost:3000/x",
      "192.168.1.1" to "http://192.168.1.1",
      "lofi beats" to "https://www.google.com/search?q=lofi%20beats",
      "javascript:alert(1)" to "https://www.google.com/search?q=javascript%3Aalert%281%29",
      "file:///C:/x.txt" to "https://www.google.com/search?q=file%3A%2F%2F%2FC%3A%2Fx.txt",
      "https://" to "https://www.google.com/search?q=https%3A%2F%2F",
      "   " to null,
    )) assertEquals(typed, url, toUrl(typed))
  }

  @Test fun theStartScreenSuggestsTwoSitesAtFirst() = assertEquals(setOf("https://www.youtube.com/", "https://www.twitch.tv/"), USUAL)
  @Test fun popularSitesCanBeOpened() = POPULAR.forEach { assertTrue(it.url, isWebUrl(it.url)) }

  @Test fun groupsGetANameThatIsStillFree() {
    val grid = Grid().add("https://m.youtube.com/watch?v=1").add("https://twitch.tv/a").add("https://twitch.tv/b").add("https://www.example.com/")
    assertEquals("YouTube + Twitch + Example", nameFor(grid, Library()))
    assertEquals("YouTube + Twitch + Example 2", nameFor(grid, Library().saveGroup("youtube + twitch + example", grid)))
    assertEquals("YouTube + Twitch + Example + 1 more", nameFor(grid.add("https://bbc.co.uk/"), Library()))
  }
}
