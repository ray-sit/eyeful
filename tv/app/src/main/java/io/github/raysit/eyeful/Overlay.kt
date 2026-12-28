package io.github.raysit.eyeful

import android.content.Context
import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.graphics.Path
import android.graphics.RadialGradient
import android.graphics.Rect
import android.graphics.RectF
import android.graphics.Shader
import android.graphics.Typeface
import android.text.StaticLayout
import android.text.TextPaint
import android.text.TextUtils
import android.view.View
import com.google.zxing.BarcodeFormat
import com.google.zxing.EncodeHintType
import com.google.zxing.qrcode.QRCodeWriter

/** What lies over the pages: the outline of the active pane, its number, the pointer, the start screen and the menu. */
class Overlay(context: Context) : View(context) {
  class Label(val number: Int, val title: String, val hasSound: Boolean)
  class Tile(val title: String, val detail: String, val isKept: Boolean = false) // a star or group, which can be removed
  class Section(val name: String, val tiles: List<Tile>)
  class Row(val text: String, val value: String? = null, val isHeading: Boolean = false, val turns: Boolean = true)

  /** What the TV remote is on instead of the pages: tiles to choose from, or a menu beside the pages. */
  class Scene(
    val link: String?, // for the QR code, or null without a network
    val number: String,
    val isFull: Boolean = false, // nothing is open, so it covers all of the screen
    val sections: List<Section> = emptyList(),
    val rows: List<Row> = emptyList(),
    val selected: Int = 0, // among the tiles, or the rows
    val isPrivate: Boolean = false,
    val hasCode: Boolean = true,
    val columns: Int = 2, // of tiles
  )

  private val unit get() = height / 1080f // everything below is for a TV of 1920 x 1080
  private val fill = Paint(Paint.ANTI_ALIAS_FLAG)
  private val text = TextPaint(Paint.ANTI_ALIAS_FLAG)
  private val logo = context.getDrawable(R.drawable.icon)!!
  private var glows = emptyList<Paint>()
  private var outline: Cell? = null
  private var label: Label? = null
  private var pointer: Pair<Float, Float>? = null
  private var isPointerFixed = false
  private var scene: Scene? = null
  private var code: Bitmap? = null
  private var codeLink: String? = null
  private var message: String? = null
  private val address get() = scene?.link?.substringBefore("/#")
  private val hideOutline = Runnable { outline = null; invalidate() }
  private val hidePointer = Runnable { pointer = null; invalidate() }
  private val hideMessage = Runnable { message = null; invalidate() }

  fun outline(cell: Cell?, label: Label?) {
    outline = cell
    this.label = label
    removeCallbacks(hideOutline)
    postDelayed(hideOutline, 3500)
    invalidate()
  }

  fun point(x: Float, y: Float, stays: Boolean = false) {
    pointer = x to y
    isPointerFixed = stays
    removeCallbacks(hidePointer)
    if (!stays) postDelayed(hidePointer, 5000)
    invalidate()
  }

  fun stopPointing() {
    if (isPointerFixed) hidePointer.run()
    isPointerFixed = false
  }

  /** A few words at the bottom, for a moment. */
  fun say(words: String) {
    message = words
    announceForAccessibility(words)
    removeCallbacks(hideMessage)
    postDelayed(hideMessage, 5000)
    invalidate()
  }

  fun show(next: Scene?) {
    scene = next
    if (next?.link != codeLink) {
      codeLink = next?.link
      code = codeLink?.let(::qr)
    }
    // All of this is drawn, so a screen reader needs it in words.
    contentDescription = next?.run {
      val tile = sections.flatMap { it.tiles }.getOrNull(selected)
      val row = rows.getOrNull(selected)
      if (tile != null) "${tile.title}. ${tile.detail}" else if (row != null) "${row.text}. ${row.value ?: ""}" else null
    }
    invalidate()
  }

  private fun qr(link: String): Bitmap {
    val bits = QRCodeWriter().encode(link, BarcodeFormat.QR_CODE, 0, 0, mapOf(EncodeHintType.MARGIN to 0))
    val pixels = IntArray(bits.width * bits.height) { if (bits[it % bits.width, it / bits.width]) Color.BLACK else Color.WHITE }
    return Bitmap.createBitmap(pixels, bits.width, bits.height, Bitmap.Config.RGB_565)
  }

  private fun write(canvas: Canvas, words: String, x: Float, y: Float, size: Float, color: Int, bold: Boolean = false, room: Float = 0f) {
    text.textSize = size * unit
    text.color = color
    text.typeface = if (bold) Typeface.DEFAULT_BOLD else Typeface.DEFAULT
    canvas.drawText(if (room > 0) TextUtils.ellipsize(words, text, room, TextUtils.TruncateAt.END).toString() else words, x, y, text)
  }

  /** The navy of the store pictures, with the two blues of the logo in opposite corners. */
  override fun onSizeChanged(w: Int, h: Int, oldW: Int, oldH: Int) {
    fun glow(x: Float, y: Float, radius: Float, color: Int) = Paint(Paint.DITHER_FLAG).apply { // without dithering a TV shows rings
      shader = RadialGradient(x * w, y * h, radius * w, color, color and 0xFFFFFF, Shader.TileMode.CLAMP)
    }
    glows = if (w == 0 || h == 0) emptyList() else listOf(glow(.05f, 0f, .75f, 0xB32F5FD0.toInt()), glow(1f, 1.1f, .55f, 0x596F9BFF))
  }

  override fun onDraw(canvas: Canvas) {
    scene?.let {
      if (it.isFull) {
        if (it.rows.isEmpty()) drawStart(canvas, it) else { drawBack(canvas, it); drawMenu(canvas, it) }
        message?.let { words -> drawMessage(canvas, words) }
        return
      }
    }
    outline?.let { cell ->
      fill.style = Paint.Style.STROKE
      fill.strokeWidth = 6 * unit
      fill.color = BLUE
      val half = 3 * unit
      canvas.drawRect(cell.x + half, cell.y + half, cell.x + cell.width - half, cell.y + cell.height - half, fill)
      fill.style = Paint.Style.FILL
      label?.let { drawLabel(canvas, cell, it) }
    }
    pointer?.let { (x, y) ->
      for ((radius, color) in listOf(24 to Color.BLACK, 19 to AMBER, 15 to Color.WHITE)) { // to be seen on any page
        fill.color = color
        canvas.drawCircle(x, y, radius * unit, fill)
      }
    }
    scene?.let { if (it.rows.isEmpty()) drawStart(canvas, it) else drawMenu(canvas, it) }
    message?.let { drawMessage(canvas, it) }
  }

  private fun drawMessage(canvas: Canvas, words: String) {
    text.textSize = 30 * unit
    text.typeface = Typeface.DEFAULT
    val half = text.measureText(words) / 2 + 32 * unit
    val isFull = scene?.isFull == true
    val middle = if (isFull && scene?.hasCode == true) 665 * unit else width / 2f // beside the code, not over it
    val bottom = height - (if (isFull) 30 else 60) * unit
    fill.style = Paint.Style.FILL
    fill.color = 0xF21D2027.toInt()
    canvas.drawRoundRect(RectF(middle - half, bottom - 70 * unit, middle + half, bottom), 35 * unit, 35 * unit, fill)
    write(canvas, words, middle - half + 32 * unit, bottom - 25 * unit, 30f, Color.WHITE)
  }

  /** The navy of the store pictures, or purple in private mode. */
  private fun drawBack(canvas: Canvas, scene: Scene) {
    canvas.drawColor(if (scene.isPrivate) PURPLE else NAVY)
    if (!scene.isPrivate) for (glow in glows) canvas.drawPaint(glow)
  }

  /** Beside the pages, so that you still see them. Below the choices is the code for a phone. */
  private fun drawMenu(canvas: Canvas, scene: Scene) {
    val foot = (if (!scene.hasCode) 14 else if (code == null) 90 else 270) * unit
    fun partOf(row: Row) = if (row.isHeading && row.text.isEmpty()) .4f else 1f // only a line
    val parts = scene.rows.sumOf { partOf(it).toDouble() }.toFloat()
    val rowHeight = minOf(58 * unit, (height - 80 * unit - foot) / parts)
    val box = RectF(width - 700 * unit, 0f, width - 40 * unit, 28 * unit + rowHeight * parts + foot)
    box.offset(0f, (height - box.height()) / 2)
    fill.style = Paint.Style.FILL
    fill.color = if (scene.isFull) dark(scene) else if (scene.isPrivate) PURPLE else NAVY
    canvas.drawRoundRect(box, 28 * unit, 28 * unit, fill)
    val left = box.left + 44 * unit
    val right = box.right - 44 * unit
    var next = box.top + 14 * unit
    scene.rows.forEachIndexed { i, row ->
      val top = next
      next += rowHeight * partOf(row)
      val base = top + rowHeight / 2 + 10 * unit
      if (row.isHeading) {
        fill.color = 0x40FFFFFF
        if (i > 0) canvas.drawRect(left, top + 4 * unit, right, top + 6 * unit, fill)
        write(canvas, row.text, left, base + 4 * unit, 28f, SOFT, room = right - left)
        return@forEachIndexed
      }
      if (i == scene.selected) {
        fill.color = 0xFF2F5FD0.toInt()
        canvas.drawRoundRect(RectF(box.left + 20 * unit, top + 2 * unit, box.right - 20 * unit, top + rowHeight - 2 * unit), 12 * unit, 12 * unit, fill)
      }
      write(canvas, row.text, left, base, 30f, Color.WHITE, i == scene.selected, right - left)
      row.value?.let {
        val words = if (i == scene.selected && row.turns) "‹  $it  ›" else it
        text.textSize = 28 * unit
        text.typeface = Typeface.DEFAULT
        val shown = TextUtils.ellipsize(words, text, 330 * unit, TextUtils.TruncateAt.END).toString()
        write(canvas, shown, right - text.measureText(shown), base, 28f, if (i == scene.selected) Color.WHITE else if (it == "Off") SOFT else BLUE)
      }
    }
    if (!scene.hasCode) return
    val top = box.bottom - foot + 14 * unit
    val code = code ?: return write(canvas, "This TV is not on a network.", left, top + 44 * unit, 28f, AMBER)
    val size = 220 * unit
    drawQr(canvas, code, RectF(left, top, left + size, top + size))
    val beside = left + size + 28 * unit
    write(canvas, "Scan with your phone,", beside, top + 40 * unit, 28f, SOFT)
    write(canvas, "or on a computer open", beside, top + 76 * unit, 28f, SOFT)
    write(canvas, address!!.substringAfter("//"), beside, top + 118 * unit, 30f, Color.WHITE, true)
    write(canvas, "and enter", beside, top + 156 * unit, 28f, SOFT)
    write(canvas, "${scene.number.take(3)} ${scene.number.drop(3)}", beside, top + 212 * unit, 48f, AMBER, true)
  }

  /** What lies on the background of the start screen. */
  private fun dark(scene: Scene) = if (scene.isPrivate) 0xFF1F1236.toInt() else 0xFF0D1228.toInt()

  private fun drawCard(canvas: Canvas, scene: Scene) {
    val room = 460 * unit
    val words = "This TV is not on a network. Connect it to your Wi-Fi, and the code appears here."
    text.textSize = 28 * unit
    text.color = AMBER
    text.typeface = Typeface.DEFAULT
    val notes = StaticLayout.Builder.obtain(words, 0, words.length, text, room.toInt()).setLineSpacing(8 * unit, 1f).build()
    val box = RectF(0f, 0f, 560 * unit, if (address == null) 160 * unit + notes.height else 870 * unit).apply { offset(width - 60 * unit - width(), (height - height()) / 2) }
    val left = box.left + 50 * unit
    fun y(down: Int) = box.top + down * unit
    fill.style = Paint.Style.FILL
    fill.color = dark(scene)
    canvas.drawRoundRect(box, 28 * unit, 28 * unit, fill)
    write(canvas, "Use your phone as remote", left, y(82), 36f, Color.WHITE, true, room)
    code?.let { code ->
      write(canvas, "Scan the code with your phone", left, y(148), 28f, SOFT)
      drawQr(canvas, code, RectF(left, y(172), left + room, y(172) + room))
      write(canvas, "Or on a computer, open", left, y(680), 28f, SOFT)
      write(canvas, address!!, left, y(722), 34f, Color.WHITE, true)
      write(canvas, "and enter this number", left, y(766), 28f, SOFT)
      write(canvas, "${scene.number.take(3)} ${scene.number.drop(3)}", left, y(826), 56f, AMBER, true)
    }
    if (address != null) return
    // Measured above, but writing has changed the size and colour since.
    text.textSize = 28 * unit
    text.color = AMBER
    text.typeface = Typeface.DEFAULT
    canvas.save()
    canvas.translate(left, y(120))
    notes.draw(canvas)
    canvas.restore()
  }

  private fun drawQr(canvas: Canvas, code: Bitmap, at: RectF) {
    fill.style = Paint.Style.FILL
    fill.color = Color.WHITE
    canvas.drawRoundRect(at, 24 * unit, 24 * unit, fill)
    val edge = at.width() * 4 / (code.width + 8) // phones need four squares of white around it
    canvas.drawBitmap(code, Rect(0, 0, code.width, code.height), RectF(at.left + edge, at.top + edge, at.right - edge, at.bottom - edge), null) // sharp, not smoothed
  }

  private fun drawLabel(canvas: Canvas, cell: Cell, label: Label) {
    val pad = 18 * unit
    val room = cell.width - 6 * pad
    text.textSize = 28 * unit
    text.typeface = Typeface.DEFAULT
    val title = TextUtils.ellipsize(label.title, text, minOf(room, 560 * unit), TextUtils.TruncateAt.END).toString()
    val number = label.number.toString()
    val box = RectF(cell.x + pad, cell.y + pad, cell.x + pad + 116 * unit + text.measureText(title) + (if (title.isEmpty()) 0f else pad), cell.y + pad + 68 * unit)
    fill.color = 0xE61D2027.toInt()
    canvas.drawRoundRect(box, 10 * unit, 10 * unit, fill)
    write(canvas, number, box.left + 22 * unit, box.top + 50 * unit, 44f, if (label.hasSound) AMBER else BLUE, true)
    drawSpeaker(canvas, box.left + 62 * unit, box.top + 34 * unit, label.hasSound)
    write(canvas, title, box.left + 110 * unit, box.top + 44 * unit, 28f, Color.WHITE)
  }

  /** The same as in the remote: with waves, or crossed out. */
  private fun drawSpeaker(canvas: Canvas, x: Float, y: Float, hasSound: Boolean) {
    fill.style = Paint.Style.STROKE
    fill.strokeWidth = 3 * unit
    fill.strokeCap = Paint.Cap.ROUND
    fill.strokeJoin = Paint.Join.ROUND
    fill.color = if (hasSound) AMBER else SOFT
    val path = Path()
    listOf(0f to -4f, 5f to -4f, 12f to -11f, 12f to 11f, 5f to 4f, 0f to 4f).forEachIndexed { i, (dx, dy) ->
      if (i == 0) path.moveTo(x + dx * unit, y + dy * unit) else path.lineTo(x + dx * unit, y + dy * unit)
    }
    path.close()
    if (hasSound) for (r in listOf(7f, 14f)) path.addArc(RectF(x + (13 - r) * unit, y - r * unit, x + (13 + r) * unit, y + r * unit), -45f, 90f)
    else {
      path.moveTo(x + 18 * unit, y - 5 * unit); path.lineTo(x + 28 * unit, y + 5 * unit)
      path.moveTo(x + 28 * unit, y - 5 * unit); path.lineTo(x + 18 * unit, y + 5 * unit)
    }
    canvas.drawPath(path, fill)
    fill.style = Paint.Style.FILL
  }

  /** Sites and groups to choose from: with the code beside them if nothing is open, else over the pages. */
  private fun drawStart(canvas: Canvas, scene: Scene) {
    val sections = scene.sections
    val selected = scene.selected
    if (scene.isFull) drawBack(canvas, scene) else canvas.drawColor(0xE60B1026.toInt())
    val left = 90 * unit
    val gap = 16 * unit
    val columns = scene.columns
    val room = (if (scene.isFull && !scene.hasCode) 1740 else 1150) * unit
    val tileWidth = (room - gap * (columns - 1)) / columns
    val tileHeight = 96 * unit // so that all of it fits, unless there are groups and stars
    val top = 190 * unit
    // The place of every heading and tile, as if there was room for all.
    var y = top
    val headings = mutableListOf<Pair<String, Float>>()
    val places = mutableListOf<Pair<Tile, RectF>>()
    for (section in sections) {
      headings += section.name to y + 32 * unit
      y += 48 * unit
      section.tiles.forEachIndexed { at, tile ->
        val x = left + at % columns * (tileWidth + gap)
        val tileTop = y + at / columns * (tileHeight + gap)
        places += tile to RectF(x, tileTop, x + tileWidth, tileTop + tileHeight)
      }
      y = places.last().second.bottom + 28 * unit
    }
    val scroll = maxOf(0f, places[selected].second.bottom + 60 * unit - height)

    logo.setBounds(left.toInt(), (70 * unit).toInt(), (left + 76 * unit).toInt(), (146 * unit).toInt())
    logo.draw(canvas)
    write(canvas, if (!scene.isFull) "Add to the TV" else if (scene.isPrivate) "Private" else "Eyeful", left + 98 * unit, 130 * unit, 60f, Color.WHITE, true)
    val hint = if (places[selected].first.isKept) "Hold OK to remove" else if (scene.isPrivate) "History and sign-ins are erased when you leave" else "Choose with the arrows and OK"
    text.textSize = 30 * unit
    text.typeface = Typeface.DEFAULT
    write(canvas, hint, left + room - text.measureText(hint), 126 * unit, 30f, SOFT)
    canvas.save()
    canvas.clipRect(0f, top - 20 * unit, width.toFloat(), height.toFloat())
    canvas.translate(0f, -scroll)
    for ((name, at) in headings) write(canvas, name, left, at, 30f, SOFT)
    places.forEachIndexed { at, (tile, box) ->
      val isOn = at == selected
      fill.style = Paint.Style.FILL
      fill.color = if (isOn) 0xFF2F5FD0.toInt() else if (scene.isFull) dark(scene) and 0xB3FFFFFF.toInt() else if (scene.isPrivate) PURPLE else NAVY
      canvas.drawRoundRect(box, 16 * unit, 16 * unit, fill)
      if (isOn) {
        fill.style = Paint.Style.STROKE
        fill.strokeWidth = 5 * unit
        fill.color = Color.WHITE
        canvas.drawRoundRect(box, 16 * unit, 16 * unit, fill)
        fill.style = Paint.Style.FILL
      }
      val inside = tileWidth - 56 * unit
      write(canvas, tile.title, box.left + 28 * unit, box.top + 42 * unit, 30f, Color.WHITE, true, inside)
      write(canvas, tile.detail, box.left + 28 * unit, box.top + 78 * unit, 28f, if (isOn) Color.WHITE else SOFT, room = inside)
    }
    canvas.restore()
    if (scene.isFull && scene.hasCode) drawCard(canvas, scene)
  }

  companion object {
    private const val BLUE = 0xFF6F9BFF.toInt()
    private const val AMBER = 0xFFFFB52E.toInt()
    private const val PURPLE = 0xFF33195C.toInt()
    private const val NAVY = 0xFF17214D.toInt()
    private const val SOFT = 0xFFCDD3E0.toInt()
  }
}
