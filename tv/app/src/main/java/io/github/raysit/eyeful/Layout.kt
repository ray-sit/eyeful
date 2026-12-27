package io.github.raysit.eyeful

import kotlin.math.ceil
import kotlin.math.min

enum class Layout { AUTO, FOCUS, SINGLE, COLUMNS, ROWS }

data class Cell(val x: Int, val y: Int, val width: Int, val height: Int)

private const val VIDEO_RATIO = 16.0 / 9

/** Where each pane goes, in the order of the panes. A pane that is not in view has no cell. */
fun arrange(layout: Layout, count: Int, width: Int, height: Int, active: Int = 0, large: Int = 0): List<Cell?> = when {
  count == 0 -> emptyList()
  layout == Layout.SINGLE -> List(count) { if (it == active) Cell(0, 0, width, height) else null }
  count == 1 -> listOf(Cell(0, 0, width, height))
  layout == Layout.COLUMNS -> split(width, count).map { (x, w) -> Cell(x, 0, w, height) }
  layout == Layout.ROWS -> split(height, count).map { (y, h) -> Cell(0, y, width, h) }
  layout == Layout.FOCUS -> focus(count, width, height, large)
  else -> grid(count, width, height)
}

/** Equal parts of a length without gaps: the start and size of each. */
private fun split(length: Int, parts: Int): List<Pair<Int, Int>> = List(parts) {
  val start = length * it / parts
  start to length * (it + 1) / parts - start
}

private fun focus(count: Int, width: Int, height: Int, large: Int): List<Cell?> {
  val side = width / 4
  val small = split(height, maxOf(2, count - 1)).iterator()
  return List(count) {
    if (it == large) Cell(0, 0, width - side, height)
    else small.next().let { (y, h) -> Cell(width - side, y, side, h) }
  }
}

/** All panes have the same size, the one that shows videos largest. A short last row is in the middle. */
private fun grid(count: Int, width: Int, height: Int): List<Cell> {
  fun rowsFor(cols: Int) = ceil(count.toDouble() / cols).toInt()
  val cols = (1..count).maxBy { min(width.toDouble() / it, height.toDouble() / rowsFor(it) * VIDEO_RATIO) }
  val across = split(width, cols)
  return split(height, rowsFor(cols)).flatMapIndexed { row, (y, h) ->
    val inRow = min(cols, count - row * cols)
    val shift = (width - across[inRow - 1].let { (x, w) -> x + w }) / 2
    across.take(inRow).map { (x, w) -> Cell(x + shift, y, w, h) }
  }
}

/** The pane beside this one in a direction, or null at the edge. */
fun neighbour(cells: List<Cell?>, from: Int, dx: Int, dy: Int): Int? {
  val here = cells.getOrNull(from) ?: return null
  fun middle(cell: Cell) = Pair(cell.x + cell.width / 2, cell.y + cell.height / 2)
  val (x, y) = middle(here)
  return cells.indices.filter { i ->
    val cell = cells[i]
    i != from && cell != null && when {
      dx > 0 -> cell.x >= here.x + here.width
      dx < 0 -> cell.x + cell.width <= here.x
      dy > 0 -> cell.y >= here.y + here.height
      else -> cell.y + cell.height <= here.y
    }
  }.minByOrNull { i ->
    val (cx, cy) = middle(cells[i]!!)
    // Straight ahead comes before nearby but off to the side.
    if (dx != 0) kotlin.math.abs(cx - x) + 3 * kotlin.math.abs(cy - y) else kotlin.math.abs(cy - y) + 3 * kotlin.math.abs(cx - x)
  }
}
