package io.github.raysit.eyeful

import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class GridTest {
  private fun grid(n: Int) = (1..n).fold(Grid()) { g, i -> g.add("https://example.com/$i") }
  private fun heard(g: Grid) = g.panes.filter { !it.muted }.map { it.id }

  @Test fun panesStayOnTheTvAndNeverOverlap() {
    for (layout in Layout.entries) for (n in 1..Grid.MAX_PANES) {
      val cells = arrange(layout, n, 1920, 1080).filterNotNull()
      for (c in cells) assertTrue("$layout $n $c", c.x >= 0 && c.y >= 0 && c.width > 0 && c.height > 0 && c.x + c.width <= 1920 && c.y + c.height <= 1080)
      for (a in cells) for (b in cells) if (a !== b) {
        assertTrue("$layout $n $a $b", a.x + a.width <= b.x || b.x + b.width <= a.x || a.y + a.height <= b.y || b.y + b.height <= a.y)
      }
    }
  }

  @Test fun aPageFromTheComputerIsWatchedAtOnce() {
    val send = JSONObject().put("do", "add").put("url", "https://example.com/sent").put("hear", true)
    val focus = grid(3).use(Layout.FOCUS).command(send)!!
    assertEquals(listOf(4, 4), listOf(focus.activeId, focus.largeId))
    assertEquals(listOf(4), heard(focus))
    val full = grid(Grid.MAX_PANES)
    assertEquals(full, full.command(send))
    assertEquals(0, Grid().command(send.put("url", "javascript:alert(1)"))!!.panes.size)
  }

  @Test fun autoGivesEveryPaneTheSameSize() {
    assertEquals(List(4) { 960 to 540 }, arrange(Layout.AUTO, 4, 1920, 1080).map { it!!.width to it.height })
    assertEquals(listOf(Cell(0, 0, 960, 540), Cell(960, 0, 960, 540), Cell(480, 540, 960, 540)), arrange(Layout.AUTO, 3, 1920, 1080))
  }

  @Test fun arrowsGoToThePaneBesideThisOne() {
    val cells = arrange(Layout.AUTO, 4, 1920, 1080)
    assertEquals(1, neighbour(cells, 0, 1, 0))
    assertEquals(2, neighbour(cells, 0, 0, 1))
    assertEquals(null, neighbour(cells, 0, -1, 0))
  }

  @Test fun onlyTheFirstPaneStartsWithSound() = assertEquals(listOf(1), heard(grid(3)))

  @Test fun okFillsTheTvWithSoundThenGoesBack() {
    val g = grid(3).select(2).ok()
    assertEquals(listOf(2), heard(g))
    assertEquals(Layout.SINGLE, g.layout)
    assertEquals(Layout.AUTO, g.ok().layout)
    assertEquals(listOf(1, 3), heard(grid(3).toggleMute(3).select(1).ok())) // it had sound already, so the others keep theirs
  }

  @Test fun okOnTheOnlyPaneGivesSoundAndKeepsTheLayout() {
    val g = grid(1).toggleMute(1).ok()
    assertEquals(listOf(1), heard(g))
    assertEquals(Layout.AUTO, g.layout)
  }

  @Test fun soundFollowsThePaneYouWatchAndLeavesTheOthersAlone() {
    val focus = grid(3).select(1).use(Layout.FOCUS).toggleMute(3).watch(2)
    assertEquals(2, focus.largeId)
    assertEquals(listOf(2, 3), heard(focus))
    assertEquals(listOf(2), heard(grid(3).select(1).use(Layout.SINGLE).select(2)))
    assertEquals(listOf(1), heard(grid(3).select(2))) // in Auto you only move the outline
  }

  @Test fun closingGoesToThePaneNextToIt() {
    assertEquals(3, grid(3).select(2).close(2).activeId)
    assertEquals(0, grid(1).close(1).activeId)
  }

  @Test fun onlyWebPagesOpen() {
    for (bad in listOf("", "file:///sdcard/x", "javascript:alert(1)", "intent://x", "content://x", "https://")) assertEquals(bad, 0, Grid().add(bad).panes.size)
    assertTrue(isWebUrl("https://example.com/a?b=c|d#e f"))
    assertEquals("https://example.com/1", grid(1).open(1, "javascript:1").panes[0].url)
    assertEquals(Grid.MAX_PANES, grid(Grid.MAX_PANES + 3).panes.size)
  }

  @Test fun aPageMayGoOnWithinItsOwnSite() {
    assertTrue(isSameSite("https://www.bbc.co.uk/a", "https://news.bbc.co.uk/b?x=|"))
    assertFalse(isSameSite("https://www.bbc.co.uk", "https://www.other.co.uk"))
    assertTrue(isSameSite("https://m.youtube.com", "https://www.youtube.com/watch?v=1"))
    assertFalse(isSameSite("https://youtube.com.evil.example", "https://youtube.com"))
    assertFalse(isSameSite("http://192.168.0.2", "http://192.168.1.2"))
    assertTrue(isSearch("https://www.google.com/search?q=a"))
    assertFalse(isSearch("https://google.evil.example/"))
  }

  @Test fun aSavedGridComesBack() {
    val g = grid(3).select(2).use(Layout.FOCUS).toggleMute(3).togglePhone(1)
    val back = Grid.read(g.save())
    assertEquals(g.panes, back.panes)
    assertEquals(listOf(g.layout, g.activeId, g.largeId), listOf(back.layout, back.activeId, back.largeId))
    assertEquals(Grid(), Grid.read("nonsense"))
    assertEquals(Grid(), Grid.read(null))
  }

  @Test fun commandsFromThePhone() {
    val g = grid(3).command(JSONObject("""{"do":"move","id":3,"to":0}"""))!!
    assertEquals(listOf(3, 1, 2), g.panes.map { it.id })
    assertEquals(Layout.ROWS, g.command(JSONObject("""{"do":"layout","value":"rows"}"""))!!.layout)
    assertEquals(g, g.command(JSONObject("""{"do":"layout","value":"nonsense"}""")))
    assertEquals(null, g.command(JSONObject("""{"do":"tap"}""")))
    val undone = g.close(1).command(JSONObject("""{"do":"add","url":"https://example.com/back","phone":true,"to":1}"""))!!
    assertEquals("https://example.com/back", undone.panes[1].url)
    assertTrue(undone.panes[1].phone)
    assertFalse(g.panes.isEmpty())
  }

  @Test fun `flicking goes through the panes and takes the sound along`() {
    val three = Grid().add("https://a.com").add("https://b.com").add("https://c.com").watch(1)
    for (layout in listOf(Layout.FOCUS, Layout.SINGLE)) {
      val start = three.use(layout)
      val seen = generateSequence(start) { it.flick(1) }.take(4).map { it.activeId }.toList()
      assertEquals(listOf(1, 2, 3, 1), seen)
      assertEquals(3, start.flick(-1).activeId)
      assertEquals(listOf(2), start.flick(1).panes.filter { !it.muted }.map { it.id })
    }
    assertEquals(2, three.use(Layout.FOCUS).select(3).flick(1).largeId) // from the large one, not the chosen one
    assertEquals(Grid(), Grid().flick(1))
  }
}
