// Canvas master at 1280 × 720 logical pixels. All motion is a function of film time.
const canvas = document.querySelector('canvas')
const g = canvas.getContext('2d', { alpha: false })
const { clamp, mix, smooth } = Fl.math
const white = '#f6f9ff', muted = '#bdcce9', lime = '#d1fe69', mint = '#80efcf', violet = '#c5a7ff', coral = '#ff927e'
const team = Fl.team.map((bit) => Fl.bits.face(document.createElement('canvas'), bit))
const clients = Fl.signs.real.map((s) => Fl.signs.canvasOf(s, 144))
const inTime = (t, at, length = 0.55) => smooth(at, at + length, t)
function box(x, y, w, h, radius, fill, line) {
  g.beginPath()
  g.roundRect(x, y, w, h, radius)
  g.fillStyle = fill
  g.fill()
  if (line) {
    g.strokeStyle = line
    g.lineWidth = 1.8
    g.stroke()
  }
}
function text(value, x, y, size, color = white, weight = 650, align = 'left', spacing = -0.035) {
  g.font = weight + ' ' + size + 'px Inter'
  g.letterSpacing = size * spacing + 'px'
  g.textAlign = align
  g.fillStyle = color
  g.fillText(value, x, y)
}
function layer(alpha, x, y, scale, paint) {
  if (alpha <= 0) return
  g.save()
  g.globalAlpha *= alpha
  g.translate(x, y)
  g.scale(scale, scale)
  paint()
  g.restore()
}
function badge(x, y, w, label, color) {
  box(x, y, w, 44, 22, color + '1c', color + '69')
  text(label, x + w / 2, y + 30, 21, color, 660, 'center')
}
function image(source, x, y, size) {
  g.imageSmoothingEnabled = !team.includes(source)
  g.drawImage(source, x - size / 2, y - size / 2, size, size)
}
function polygon(points, fill) {
  g.beginPath()
  points.forEach(([x, y]) => g.lineTo(x, y))
  g.closePath()
  g.fillStyle = fill
  g.fill()
}
function parcel(x, y, scale) {
  layer(1, x, y, scale, () => {
    polygon([[-90,-45],[0,0],[0,102],[-90,56]], '#e5853e')
    polygon([[0,0],[90,-45],[90,56],[0,102]], '#b45239')
    polygon([[0,-90],[90,-45],[0,0],[-90,-45]], '#ffce76')
    polygon([[33,-74],[55,-63],[-35,-17],[-57,-28]], '#fff0b1')
    polygon([[-57,-28],[-35,-17],[-35,16],[-57,5]], '#ffca8d')
    polygon([[44,0],[76,-16],[76,11],[44,27]], '#fff0d7')
  })
}
function pointer(x, y, t) {
  layer(1, x, y, 1, () => {
    if (t > 0 && t < 0.5) {
      g.strokeStyle = white
      g.lineWidth = 5 * (1 - t * 2)
      g.beginPath()
      g.arc(0, 0, t * 105, 0, Math.PI * 2)
      g.stroke()
    }
    const shape = [[0,0],[10,52],[21,39],[32,59],[43,53],[31,33],[49,31]]
    polygon(shape, '#07121d')
    layer(1, 5, 7, 0.72, () => polygon(shape, lime))
  })
}
function row(t, at, y, who, task, color, status) {
  const p = inTime(t, at)
  layer(p, 655 + 65 * (1 - p), y, 1, () => {
    box(0, 0, 550, 128, 24, '#151f39', color + '80')
    image(team[who], 67, 61 - 3 * Math.sin(4 * t + who), 104)
    text(Fl.team[who].name + '   /   ' + Fl.team[who].title, 132, 45, 23, color)
    text(task, 132, 89, 29)
    if (status) badge(407, 15, 123, status, color)
  })
}
function action(t, at, label, result, color = lime) {
  const active = t >= at
  box(36, 290, 414, 77, 18, active ? '#17423c' : color)
  text(active ? result : label, 243, 340, 30, active ? mint : '#112415', 730, 'center')
  const m = inTime(t, at - 0.95, 0.95)
  layer(m * (1 - inTime(t, at + 0.48)), 0, 0, 1, () => pointer(322 + (1 - m) * 140, 342 + (1 - m) * 80, t - at))
}
function panel(t, title, color, drawBody) {
  const p = inTime(t, -0.15, 0.85)
  layer(p, 687 + 95 * (1 - p), 149 + 4 * Math.sin(1.9 * t), 1, () => {
    box(0, 12, 486, 407, 34, '#453f73')
    box(0, 0, 486, 407, 34, '#141f38', '#555d88')
    text(title, 36, 62, 24, color, 700, 'left', 0.06)
    box(36, 88, 414, 2, 0, '#38435e')
    drawBody()
  })
}
function checkout(t) {
  panel(t, 'ORBIT SHOP', violet, () => {
    const first = inTime(t, 2.2, 0.38)
    const second = inTime(t, 2.65, 0.42)
    parcel(243 - 102 * second, 187, 0.83)
    layer(second, 340, 187 - 40 * (1 - second), second, () => parcel(0, 0, 0.83))
    if (first > 0 && second < 1) box(110, 279, 265, 2, 0, mint)
    action(t, 2.2, 'Place order', second ? '2 orders created' : 'Order placed')
  })
}
function brief(t) {
  panel(t, 'NEW TASK', mint, () => {
    text('Stop duplicate orders', 36, 147, 36)
    text('One checkout should', 36, 203, 29, muted, 510)
    text('create exactly one order.', 36, 241, 29, muted, 510)
    action(t, 3, 'Create task', 'Task added')
  })
}
function rule(t) {
  panel(t, 'PROJECT RULE', violet, () => {
    text('Before fixing a bug,', 36, 165, 37)
    text('write a failing test.', 36, 216, 37, lime)
    action(t, 4, 'Publish rule', 'Saved to Orbit Shop')
  })
}
function spread(t) {
  box(698, 165, 476, 128, 24, '#20354b', '#76cbb5')
  image(mark, 762, 228, 73)
  text('Orbit Shop', 822, 221, 33)
  text('Test before fixing', 822, 258, 25, mint)
  clients.forEach((icon, i) => {
    const x = 745 + i * 192, p = inTime(t, 0.35 + 0.55 * i, 0.9)
    g.strokeStyle = Fl.signs.real[i].color
    g.lineWidth = 3
    g.beginPath()
    g.moveTo(937, 294)
    g.bezierCurveTo(937, 358, x, 330, x, 415)
    g.setLineDash([300 * p, 320])
    g.stroke()
    g.setLineDash([])
    layer(0.35 + p * 0.65, x, 439 - p * 8, 1, () => {
      image(icon, 0, 0, 100)
      text(Fl.signs.real[i].name, 0, 94, 25, white, 620, 'center')
    })
  })
}
const scenes = [
  [0, 'ORBIT SHOP', 'One checkout.', 'Two orders.', 'A customer reports a bug.', 'Where do you start?', coral, checkout],
  [7, '01    /    SET THE GOAL', 'Give the team', 'a clear goal.', 'Make the expected result', 'part of the task.', mint, brief],
  [12, '02    /    ASSIGN THE WORK', 'Give each', 'agent a job.', 'Rivet fixes checkout.', 'Fizz tries to break it.', violet, (t) => {
    row(t, 0.12, 208, 0, 'Fix duplicate orders', lime)
    row(t, 1, 362, 2, 'Check for duplicates', violet)
  }],
  [17, '03    /    REVIEW', 'It works.', 'Will it last?', 'The fix passes today.', 'Lens spots a missing test.', coral, (t) => {
    row(t, 0, 144, 0, 'Checkout updated', mint, 'Done')
    row(t, 0.7, 291, 2, 'One order created', mint, 'Passed')
    row(t, 2, 438, 1, 'Add a regression test', coral, 'Review')
  }],
  [23, '03    /    REVIEW', 'You decide', 'what ships.', 'Ask for a test that fails', 'on the original bug.', mint, (t) => {
    panel(t, 'CHECKOUT TEST', mint, () => {
      text('Before the fix', 36, 154, 29)
      badge(300, 121, 144, '2 orders', coral)
      text('After the fix', 36, 231, 29)
      layer(inTime(t, 0.9), 0, 0, 1, () => badge(300, 198, 144, '1 order', mint))
      action(t, 3, 'Mark done', 'Checkout fixed')
    })
  }],
  [28, '04    /    SAVE THE LESSON', 'Make the fix', 'count twice.', 'Publish a project rule for', 'the next bug your team finds.', lime, rule],
  [36, '04    /    SAVE THE LESSON', 'Change tools.', 'Keep the rule.', 'Your project carries the', 'decision across agents.', mint, spread],
  [43, '05    /    NEXT RELEASE', 'A refund bug.', 'A new agent.', 'The first thing it writes?', 'A test that catches the bug.', violet, (t) => {
    panel(t, 'NEW SESSION   /   REFUNDS', violet, () => {
      image(clients[1], 68, 151, 64)
      text('Codex', 118, 163, 34)
      text('Rule loaded from Orbit Shop', 36, 222, 27, muted)
      for (const [i, label] of ['Test catches duplicate refund', 'Fix passes the test'].entries()) {
        const p = inTime(t, 2.5 + 4 * i)
        layer(p, 36, 280 + i * 56 + (1 - p) * 12, 1, () => {
          box(0, -22, 14, 14, 4, i ? mint : coral)
          text(label, 28, -5, 26, i ? mint : coral)
        })
      }
    })
  }],
  [53, 'FLEDGENT', 'You lead.', 'It grows.', 'Every decision you keep', 'helps your next task.', lime, (t) => {
    for (let i = 0; i < 3; ++i) {
      g.beginPath()
      g.ellipse(937, 350, 205 + i * 64, 85 + i * 45, -0.4, 0, Math.PI * 2)
      g.strokeStyle = ['#a0df9888', '#98abff77', '#b296f655'][i]
      g.lineWidth = 2
      g.stroke()
    }
    image(mark, 937, 336 + Math.sin(t * 2.3) * 9, 236)
    for (let i = 0; i < 3; ++i) {
      const a = 2.094 * i + t * 0.36
      image(team[i], 937 + 279 * Math.cos(a), 340 + 185 * Math.sin(a - 0.5), 122)
    }
  }],
]
const sky = document.createElement('canvas')
sky.width = canvas.width
sky.height = canvas.height
const bg = sky.getContext('2d')
bg.scale(1.5, 1.5)
const light = bg.createRadialGradient(941, 324, 32, 941, 324, 810)
light.addColorStop(0, '#49417f')
light.addColorStop(0.48, '#1a244d')
light.addColorStop(1, '#080e20')
bg.fillStyle = light
bg.fillRect(0, 0, 1280, 720)
for (let i = 1; i <= 320; ++i) {
  bg.fillStyle = i % 3 ? '#a1bbec55' : '#dbedff9c'
  const size = i % 12 ? 1.7 : 3
  bg.fillRect((i * 731) % 1279, (i * i * 219) % 719, size, size)
}
function draw(time) {
  g.setTransform(1, 0, 0, 1, 0, 0)
  g.drawImage(sky, 0, 0)
  g.scale(1.5, 1.5)
  image(mark, 96, 78, 50)
  text('Fledgent', 134, 91, 34, white, 750)
  text('Orbit Shop    /    Sample project', 1206, 88, 22, muted, 540, 'right')
  const i = scenes.findLastIndex(([start]) => time >= start)
  const [start, section, line1, line2, body1, body2, color, paint] = scenes[i]
  const t = time - start
  const fade = 1 - inTime(time, (scenes[i + 1]?.[0] ?? 61) - 0.22, 0.22)
  layer(fade, 0, 0, 1, () => {
    const enter = i ? inTime(t, -0.05, 0.35) : 1
    layer(enter, 72, 22 * (1 - enter), 1, () => {
      text(section, 3, 215, 22, color, 680, 'left', 0.095)
      text(line1, 0, 323, 78, white, 780, 'left', -0.06)
      text(line2, 0, 414, 78, color, 780, 'left', -0.06)
      layer(inTime(t, 0.42), 0, 0, 1, () => {
        text(body1, 4, 498, 33, muted, 500)
        text(body2, 4, 544, 33, muted, 500)
      })
    })
    paint(t)
  })
  box(74, 641, 1132, 5, 3, '#ffffff26')
  box(74, 641, Math.max(5, 1132 * time / 60), 5, 3, color)
  return canvas.toDataURL('image/jpeg', 0.96).split(',')[1]
}

// Leave the lower left open for the native-sized, keyboard-accessible play action.
function cover() {
  g.drawImage(sky, 0, 0)
  g.scale(1.5, 1.5)
  image(mark, 114, 116, 86)
  text('Fledgent', 173, 135, 54, white, 740)
  text('One checkout.', 82, 313, 92, white, 780, 'left', -0.065)
  text('Two orders.', 82, 419, 92, coral, 780, 'left', -0.065)
  for (const r of [230, 305]) {
    g.strokeStyle = '#b8b1ff59'
    g.lineWidth = 2.5
    g.beginPath()
    g.ellipse(982, 363, r * 0.9, r, 0.5, 0, 2 * Math.PI)
    g.stroke()
  }
  image(team[0], 961, 296, 339)
  parcel(841, 460, 1.19)
  parcel(1084, 482, 1.37)
  for (const [x, y] of [[785, 191], [1081, 92], [1175, 286], [758, 564], [956, 607]]) {
    box(x - 4, y - 18, 8, 36, 1, lime)
    box(x - 17, y - 4, 34, 8, 1, lime)
  }
  return canvas.toDataURL('image/webp', 0.94).split(',')[1]
}
