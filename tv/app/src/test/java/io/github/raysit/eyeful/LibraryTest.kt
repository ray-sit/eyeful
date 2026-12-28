package io.github.raysit.eyeful

import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class LibraryTest {
  private val panes = Grid().add("https://www.youtube.com/watch?v=1").add("https://twitch.tv/a").add("https://twitch.tv/b").use(Layout.FOCUS)
  private fun Library.run(vararg c: Pair<String, Any>) = command(JSONObject(mapOf(*c)), panes)!!

  @Test fun starsAreAddedRenamedMovedAndRemoved() {
    var kept = Library().run("do" to "star", "url" to "https://a.com/", "title" to "A").run("do" to "star", "url" to "https://www.b.com/x", "title" to " ")
    assertEquals(listOf("A", "b.com"), kept.stars.map { it.title })
    kept = kept.run("do" to "star", "url" to "https://a.com/", "title" to "First").run("do" to "moveStar", "url" to "https://www.b.com/x", "to" to 0)
    assertEquals(listOf("b.com", "First"), kept.stars.map { it.title })
    assertEquals(listOf("First"), kept.run("do" to "unstar", "url" to "https://www.b.com/x").stars.map { it.title })
    assertEquals(kept, kept.run("do" to "moveStar", "url" to "https://none.com/", "to" to 0))
  }

  @Test fun onlyWebPagesAreStarredAndNamesAreCleaned() {
    for (bad in listOf("", "javascript:alert(1)", "file:///x", "intent://x")) assertEquals(bad, 0, Library().star(bad, "x").stars.size)
    assertEquals("a b", Library().star("https://a.com/", "a\n\u202Eb").stars[0].title)
  }

  @Test fun groupsKeepThePanesAndTheLayout() {
    var kept = Library().run("do" to "saveGroup", "name" to "News").run("do" to "saveGroup", "name" to "news")
    assertEquals(listOf("news"), kept.groups.map { it.name }) // the same name again replaces it
    assertEquals("3 panes: youtube.com, twitch.tv", detailOf(kept.groups[0]))
    kept = kept.saveGroup("Games", panes).run("do" to "renameGroup", "name" to "Games", "title" to "NEWS")
    assertEquals(listOf("news", "Games"), kept.groups.map { it.name }) // a name that is taken
    kept = kept.run("do" to "renameGroup", "name" to "news", "title" to "Morning").run("do" to "moveGroup", "name" to "Games", "to" to 0)
    assertEquals(listOf("Games", "Morning"), kept.groups.map { it.name })
    assertEquals(listOf("Games"), kept.run("do" to "removeGroup", "name" to "morning").groups.map { it.name })
    assertEquals(0, Library().saveGroup("Empty", Grid()).groups.size)
  }

  @Test fun whatIsSavedComesBack() {
    val kept = Library().star("https://a.com/", "A").saveGroup("News", panes)
    val back = Library.read(kept.save())
    assertEquals(kept.stars, back.stars)
    assertEquals(panes.panes.map { it.url }, back.group("News")!!.grid.panes.map { it.url })
    assertEquals(Layout.FOCUS, back.group("News")!!.grid.layout)
    for (bad in listOf(null, "", "x", "[]", """{"stars":[1,{"url":"file:///x"}],"groups":[{"name":"x","grid":"y"}]}""")) assertEquals(Library(), Library.read(bad))
  }

  @Test fun thereIsALimit() {
    val many = (1..99).fold(Library()) { all, i -> all.star("https://a.com/$i", "$i").saveGroup("$i", panes) }
    assertEquals(Library.MAX_STARS to Library.MAX_GROUPS, many.stars.size to many.groups.size)
  }

  @Test fun otherCommandsAreNotItsOwn() = assertNull(Library().command(JSONObject("""{"do":"mute","id":1}"""), panes))

  @Test fun aGroupGetsNewNumbersSoThatNoOldPageIsTakenForIt() {
    val opened = panes.select(2).renumber(7)
    assertEquals(listOf(7, 8, 9), opened.panes.map { it.id })
    assertEquals(8, opened.activeId)
    assertEquals(9, opened.largeId)
    assertTrue(opened.nextId > 9)
  }

  @Test fun arrowsGoThroughTheTiles() {
    val sections = listOf(3, 0, 2) // two rows, the second with one tile, and then one row
    assertEquals(1, stepTiles(sections, 2, 0, 1, 0))
    assertEquals(1, stepTiles(sections, 2, 1, 1, 0))
    assertEquals(2, stepTiles(sections, 2, 1, 0, 1)) // no tile straight below
    assertEquals(3, stepTiles(sections, 2, 2, 0, 1))
    assertEquals(4, stepTiles(sections, 2, 4, 0, 1))
    assertEquals(0, stepTiles(sections, 2, 99, 0, 1))
  }
}
