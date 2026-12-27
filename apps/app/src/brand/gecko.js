import { MARKS } from "./shapes.js"
// ===== jidai-code: a gecko that lives in a field of dots =====
const TAU = Math.PI * 2,
  lerp = (a, b, t) => a + (b - a) * t,
  clamp = (v, a, b) => (v < a ? a : v > b ? b : v),
  ss = (a, b, x) => {
    x = clamp((x - a) / (b - a), 0, 1)
    return x * x * (3 - 2 * x)
  },
  norm = (a) => {
    while (a > Math.PI) a -= TAU
    while (a < -Math.PI) a += TAU
    return a
  },
  rnd = (a, b) => a + Math.random() * (b - a)
const lerp3 = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]
const rgb = (h) => [parseInt(h.slice(1, 3), 16) / 255, parseInt(h.slice(3, 5), 16) / 255, parseInt(h.slice(5, 7), 16) / 255]
const THEME = {
  tokay: {
    night: {
      bg: "#090C0F",
      rest: "#262E34",
      lo: "#3459C4",
      mid: "#7F9FF7",
      hi: "#DCE6FF",
      spot: "#FF7A2F",
      print: "#6D8CE6",
      lamp: "#FFC766",
      bug: "#FF8A3D",
      tongue: "#FFC2B0",
    },
    day: {
      bg: "#F4F6F5",
      rest: "#CDD5D6",
      lo: "#6E8FEF",
      mid: "#2F57D6",
      hi: "#142C86",
      spot: "#EE5001",
      print: "#7E97E0",
      lamp: "#F2B233",
      bug: "#EE5001",
      tongue: "#E5674A",
    },
  },
  house: {
    night: {
      bg: "#0C1130",
      rest: "#262F5C",
      lo: "#A08A5C",
      mid: "#F1E2BE",
      hi: "#FFFDF4",
      spot: "#C9822B",
      print: "#8F8266",
      lamp: "#FFC23C",
      bug: "#FF8A3D",
      tongue: "#FFC2B0",
    },
    day: {
      bg: "#F4F6FB",
      rest: "#CDD4E6",
      lo: "#F0C04E",
      mid: "#D99200",
      hi: "#A66A00",
      spot: "#0B0F12",
      print: "#E8CB84",
      lamp: "#FFC23C",
      bug: "#EE5001",
      tongue: "#E5674A",
    },
  },
}
// The band that is "now" goes from one side of the window to the other. The animal is pale on it, by day as well.
const PALE = { lo: "#3F5CC8", mid: "#F6E8C4", hi: "#FFFFFF", spot: "#E09A22", print: "#8EA6F2", tongue: "#FFC2B0", lamp: "#FFC23C", bug: "#FFC23C" }
const NOW = { night: { ...PALE, bg: "#2F50C4", rest: "#4C6BDA" }, day: { ...PALE, bg: "#2747B8", rest: "#4766D2" } }
/** Its edge: rows of dots that grow until they are one colour. */
const EDGE = [5.4, 4.2, 3.1, 2.1, 1.3]
for (const k of [...Object.values(THEME), NOW])
  for (const t of Object.values(k)) t.v = Object.fromEntries(Object.entries(t).map(([k, h]) => [k, rgb(h)]))

// How much of what passes behind a line of words is left.
const SOFT = { day: 0.55, night: 0.44 }

// ---- drawing: every dot on screen goes through here
class Ink {
  constructor(cv) {
    this.cv = cv
    const g = cv.getContext("webgl", { antialias: false, premultipliedAlpha: false, alpha: false })
    this.n = 0
    this.d = new Float32Array(7 * 16000)
    if (!g) {
      this.c = cv.getContext("2d")
      if (!this.c) throw new Error("This browser can't draw on a canvas")
      return
    }
    this.g = g
    // A browser may take the drawing surface away, for example after sleep, and give it back later.
    cv.addEventListener("webglcontextlost", (e) => {
      e.preventDefault()
      this.lost = true
    })
    cv.addEventListener("webglcontextrestored", () => {
      this.lost = false
      this.prepare()
      if (this.w) this.size(this.w, this.h)
      this.onback?.()
    })
    this.prepare()
  }
  prepare() {
    const g = this.g
    const sh = (t, s) => {
        const o = g.createShader(t)
        g.shaderSource(o, s)
        g.compileShader(o)
        return o
      },
      p = (this.p = g.createProgram())
    g.attachShader(
      p,
      sh(
        g.VERTEX_SHADER,
        "attribute vec2 a;attribute float r;attribute vec4 c;uniform vec3 u;varying vec4 k;varying float q;void main(){gl_Position=vec4(a.x/u.x*2.-1.,1.-a.y/u.y*2.,0.,1.);q=r*u.z;gl_PointSize=q*2.+2.;k=c;}",
      ),
    )
    g.attachShader(
      p,
      sh(
        g.FRAGMENT_SHADER,
        "precision mediump float;varying vec4 k;varying float q;void main(){float d=length(gl_PointCoord-.5)*(q*2.+2.);gl_FragColor=vec4(k.rgb,k.a*clamp(q-d+.5,0.,1.));}",
      ),
    )
    g.linkProgram(p)
    g.useProgram(p)
    this.b = g.createBuffer()
    g.bindBuffer(g.ARRAY_BUFFER, this.b)
    let o = 0
    for (const [n, s] of [
      ["a", 2],
      ["r", 1],
      ["c", 4],
    ]) {
      const l = g.getAttribLocation(p, n)
      g.enableVertexAttribArray(l)
      g.vertexAttribPointer(l, s, g.FLOAT, false, 28, o)
      o += s * 4
    }
    this.u = g.getUniformLocation(p, "u")
    g.enable(g.BLEND)
    g.blendFunc(g.SRC_ALPHA, g.ONE_MINUS_SRC_ALPHA)
  }
  size(w, h) {
    const z = (this.z = Math.min(2, self.devicePixelRatio || 1))
    this.w = w
    this.h = h
    this.cv.width = Math.round(w * z)
    this.cv.height = Math.round(h * z)
    if (this.g) this.g.viewport(0, 0, this.cv.width, this.cv.height)
  }
  dot(x, y, r, c, a) {
    if (r < 0.12 || a < 0.01) return
    let i = this.n * 7
    if (i + 7 > this.d.length) {
      const e = new Float32Array(this.d.length * 2)
      e.set(this.d)
      this.d = e
    }
    const d = this.d
    d[i] = x
    d[i + 1] = y
    d[i + 2] = r
    d[i + 3] = c[0]
    d[i + 4] = c[1]
    d[i + 5] = c[2]
    d[i + 6] = a
    this.n++
  }
  show(bg, bands = []) {
    const g = this.g
    if (this.lost) {
      this.n = 0
      return
    }
    if (g) {
      g.clearColor(bg[0], bg[1], bg[2], 1)
      g.clear(g.COLOR_BUFFER_BIT)
      if (bands.length) {
        const z = this.z
        g.enable(g.SCISSOR_TEST)
        for (const b of bands) {
          g.scissor(Math.round(b.x * z), Math.round((this.h - b.y - b.h) * z), Math.round(b.w * z), Math.round(b.h * z))
          g.clearColor(b.c[0], b.c[1], b.c[2], 1)
          g.clear(g.COLOR_BUFFER_BIT)
        }
        g.disable(g.SCISSOR_TEST)
      }
      g.uniform3f(this.u, this.w, this.h, this.z)
      g.bufferData(g.ARRAY_BUFFER, this.d.subarray(0, this.n * 7), g.DYNAMIC_DRAW)
      g.drawArrays(g.POINTS, 0, this.n)
    } else {
      const c = this.c,
        d = this.d,
        s = (q) => `rgb(${q.map((v) => (v * 255) | 0).join()})`
      c.setTransform(this.z, 0, 0, this.z, 0, 0)
      c.globalAlpha = 1
      c.fillStyle = s([...bg])
      c.fillRect(0, 0, this.w, this.h)
      for (const b of bands) {
        c.fillStyle = s(b.c)
        c.fillRect(b.x, b.y, b.w, b.h)
      }
      for (let i = 0; i < this.n * 7; i += 7) {
        c.globalAlpha = d[i + 6]
        c.fillStyle = s([d[i + 3], d[i + 4], d[i + 5]])
        c.beginPath()
        c.arc(d[i], d[i + 1], d[i + 2], 0, TAU)
        c.fill()
      }
    }
    this.n = 0
  }
}

// ---- the animal, in its own units: 100 long
const GAP = 5,
  NJ = 20,
  SH = 5,
  HI = 9.5
// how wide the body is at each joint, from the snout to the tip of the tail
const WID = {
  tokay: [7.4, 10.6, 11.6, 10, 7.2, 7, 8.4, 9.4, 9.2, 7.8, 5.6, 4.7, 5.6, 5.9, 5.5, 4.7, 3.8, 2.8, 1.9, 1],
  house: [6.2, 9.2, 10.2, 8.4, 5.8, 6, 7.4, 8.2, 7.8, 6.2, 4.6, 4.4, 5.6, 5.8, 5.4, 4.7, 3.9, 3, 2.1, 1.1],
}
class Gecko {
  constructor(x, y, k, h = 0) {
    this.k = k
    this.x = x
    this.y = y
    this.h = h
    this.v = 0
    this.t = rnd(0, 9)
    this.curl = 0
    this.p = Array.from({ length: NJ }, (_, i) => ({ x: x - Math.cos(h) * i * GAP * k, y: y - Math.sin(h) * i * GAP * k }))
    this.f = [
      [1, SH, 8, 21],
      [-1, SH, 8, 21],
      [1, HI, -5, 20],
      [-1, HI, -5, 20],
    ].map(([side, j, fw, lat], i) => ({ side, j, fw, lat, pair: i == 0 || i == 3 ? 0 : 1, s: 1, sq: 0, a: 0 }))
    for (const f of this.f) {
      const w = this.want(f, 0)
      f.x = f.fx = f.tx = w.x
      f.y = f.fy = f.ty = w.y
      f.a = w.a
      f.s = 1
    }
    this.yaw = 0
    this.yawT = 0
    this.tail = 1
    this.curl = 0
    this.curlT = 0
    this.tongue = 0
    this.glow = 1
    this.glowT = 1
    this.puff = 0
    this.low = 0
    this.twitch = 0
  }
  at(u) {
    const i = clamp(Math.floor(u), 0, NJ - 2),
      t = u - i,
      a = this.p[i],
      b = this.p[i + 1]
    return { x: lerp(a.x, b.x, t), y: lerp(a.y, b.y, t), a: Math.atan2(a.y - b.y, a.x - b.x) }
  }
  want(f, lead) {
    const s = this.at(f.j),
      c = Math.cos(s.a),
      n = Math.sin(s.a),
      k = this.k,
      F = (f.fw + lead) * k,
      L = f.lat * f.side * k * (1 - 0.46 * this.curl)
    return { x: s.x + c * F - n * L, y: s.y + n * F + c * L, a: s.a + f.side * (f.j == SH ? 0.72 : 1.95) }
  }
  step(dt, on) {
    this.t += dt
    const k = this.k,
      g = this.goal
    let sp = 0
    if (g) {
      const dx = g.x - this.x,
        dy = g.y - this.y,
        D = Math.hypot(dx, dy)
      if (D > (g.near || 9 * k) * (1 + Math.max(0, (g.t || 0) - 1.6) * 0.55)) {
        sp = g.speed * ss(0, 52 * k, D + 14 * k)
        const to = Math.atan2(dy, dx) + Math.sin(this.t * (3 + this.v / (8 * k))) * 0.2 * Math.min(1, this.v / (40 * k)),
          da = norm(to - this.h),
          turn = (0.3 + this.v / (24 * k)) * dt
        g.t = (g.t || 0) + dt
        this.h += clamp(da * dt * 5, -turn, turn)
        sp *= lerp(1, 0.42, clamp((Math.abs(da) - 0.5) / 1.6, 0, 1))
        this.got = false
      } else this.got = true
    }
    this.v = lerp(this.v, sp, 1 - Math.pow(sp > this.v ? 0.004 : 0.0004, dt))
    if (this.v < 0.6 * k && !sp) this.v = 0
    this.curl = lerp(this.curl, this.curlT, 1 - Math.pow(0.25, dt))
    this.glow = lerp(this.glow, this.glowT, 1 - Math.pow(0.1, dt))
    this.puff = Math.max(0, this.puff - dt * 2.6)
    if (this.curl > 0.02 || this.curlT) {
      this.base = null
    } else if (this.v > 0) {
      this.x += Math.cos(this.h) * this.v * dt
      this.y += Math.sin(this.h) * this.v * dt
      this.yaw = 0
      this.base = null
    } else {
      // standing: only the neck turns
      if (!this.base) {
        const q = this.p[4]
        this.base = {
          h: Math.atan2(this.y - q.y, this.x - q.x),
          L: Math.hypot(this.x - q.x, this.y - q.y),
          y0: norm(this.h - Math.atan2(this.y - q.y, this.x - q.x)),
        }
        this.yaw = 0
      }
      this.yaw = lerp(this.yaw, this.yawT, 1 - Math.pow(0.02, dt))
      const q = this.p[4],
        b = this.base
      this.x = q.x + Math.cos(b.h + this.yaw * 0.62) * b.L
      this.y = q.y + Math.sin(b.h + this.yaw * 0.62) * b.L
      this.h = b.h + b.y0 * Math.pow(0.2, dt) + this.yaw
      b.y0 *= Math.pow(0.2, dt)
    }
    this.follow(dt)
    const st = (13 + Math.min(6, this.v / (24 * k))) * k,
      air = [0, 1].map((q) => this.f.some((f) => f.pair == q && f.s < 1))
    for (const f of this.f) {
      f.sq = Math.max(0, f.sq - dt * 4.2)
      if (f.s < 1) {
        f.s = Math.min(1, f.s + dt * (5.2 + this.v / (10 * k)))
        const e = f.s * f.s * (3 - 2 * f.s)
        f.x = lerp(f.fx, f.tx, e)
        f.y = lerp(f.fy, f.ty, e)
        f.a = f.fa + norm(f.ta - f.fa) * e
        if (f.s == 1) {
          f.sq = 1
          on && on(f)
        }
      } else {
        const w = this.want(f, 0)
        if ((Math.hypot(w.x - f.x, w.y - f.y) > st || Math.abs(norm(w.a - f.a)) > 1) && !air[1 - f.pair]) {
          const q = this.want(f, clamp(this.v / (6.5 * k), 0, 15))
          f.fx = f.x
          f.fy = f.y
          f.fa = f.a
          f.tx = q.x
          f.ty = q.y
          f.ta = q.a
          f.s = 0
          air[f.pair] = true
        }
      }
    }
  }
  follow(dt) {
    const p = this.p,
      k = this.k,
      c = this.curl
    p[0].x = this.x
    p[0].y = this.y
    let pa = this.h
    for (let i = 1; i < NJ; i++) {
      const a = p[i - 1],
        b = p[i]
      let r = norm(Math.atan2(a.y - b.y, a.x - b.x) - pa)
      if (i > 10) {
        r += Math.sin(this.t * 1.5 - i * 0.4) * 0.01 * (i - 10) * (this.v > 0 ? 0.5 : 1)
        if (this.twitch && i > 15) r += Math.sin(this.t * 17 - i) * 0.1 * this.twitch
      }
      const bend = (i < 4 ? 0.2 : i < 11 ? 0.3 : 0.335) * (this.side || 1)
      if (c > 0.01) r = lerp(r, bend, 1 - Math.exp(-dt * c * 2.8))
      const lim = Math.max(i < 3 ? 0.1 : i < 5 ? 0.17 : i < 11 ? 0.26 : 0.4, Math.abs(bend) * c)
      r = clamp(r, -lim, lim)
      pa += r
      b.x = a.x - Math.cos(pa) * GAP * k
      b.y = a.y - Math.sin(pa) * GAP * k
    }
  }
  limb(f) {
    const k = this.k,
      s = this.at(f.j),
      L = f.j == SH ? 5 : 5.2,
      sx = s.x - Math.sin(s.a) * L * f.side * k,
      sy = s.y + Math.cos(s.a) * L * f.side * k,
      dx = f.x - sx,
      dy = f.y - sy,
      d = Math.hypot(dx, dy) || 1,
      l = 12.4 * k,
      h = Math.sqrt(Math.max(0, l * l - (d * d) / 4)),
      b = (f.j == SH ? -1 : 1) * f.side
    return [sx, sy, (sx + f.x) / 2 + (dy / d) * h * b * 0.8, (sy + f.y) / 2 - (dx / d) * h * b * 0.8]
  }
  snout(d = 0) {
    return [this.x + Math.cos(this.h) * (7 + d) * this.k, this.y + Math.sin(this.h) * (7 + d) * this.k]
  }
}
const SPOT = [
  [1.1, 0],
  [3.3, 0.44],
  [3.3, -0.44],
  [5.5, 0],
  [7.1, 0.5],
  [7.1, -0.5],
  [8.7, 0],
  [10.3, 0],
]
const spotAt = (u, v, w) => {
  if (u > 11.2) {
    const q = Math.abs(((u - 11.2) % 2.7) - 1.6)
    return q < 0.42 ? 1 : 0
  }
  let m = 0
  for (const [a, b] of SPOT) {
    const du = (u - a) * GAP,
      dv = (v - b) * w,
      d = Math.sqrt(du * du + dv * dv)
    if (d < 2.5) return 1
  }
  return m
}

// a house gecko is pale, with a few dark freckles, and its tail is ringed
const FRECK = [
  [1.6, 0.35],
  [2.6, -0.5],
  [4.4, 0.3],
  [5.6, -0.35],
  [6.8, 0.45],
  [7.9, -0.2],
  [9.2, 0.35],
  [10.2, -0.3],
]
const bandAt = (u, v, w) => {
  if (u > 10.8) return (u - 10.8) % 1.9 > 1 ? 1 : 0
  for (const [a, b] of FRECK) {
    const du = (u - a) * GAP,
      dv = (v - b) * w
    if (du * du + dv * dv < 2.9) return 0.8
  }
  return 0
}
const SKIN = { tokay: spotAt, house: bandAt }

class World {
  constructor(cv, o = {}) {
    this.ink = o.mute ? { size() {}, dot() {}, show() {} } : new Ink(cv)
    this.cv = cv
    this.o = { gap: 8, k: 2.3, theme: "night", prints: true, cursor: true, rest: 1, ...o }
    this.waves = []
    this.prints = []
    this.bugs = []
    this.bits = []
    this.t = 0
    this.mx = -999
    this.my = -999
    this.clear = []
    this.theme = this.o.theme
    this.tm = {}
    this.bands = []
  }
  get kind() {
    return this.o.kind || "tokay"
  }
  get c() {
    return THEME[this.kind][this.theme].v
  }
  /** Where the bands are. They keep to the rows of the resting dots, so that their edges are made of these. */
  setBands(list) {
    const S = this.o.gap * Math.max(1, Math.round(8 / this.o.gap))
    const row = (y) => this.oy + (Math.round((y - this.oy) / S) - 0.5) * S
    this.bands = list
      .filter((b) => b.w > 1 && b.h > 1)
      .map((b) => {
        const y = row(b.y)
        return { x: b.x, y, w: b.w, h: row(b.y + b.h) - y, c: NOW[this.theme].v.bg }
      })
  }
  /** The colours that belong to a place: on the band others than beside it. */
  on(x, y) {
    for (const b of this.bands) if (y > b.y && y < b.y + b.h && x > b.x && x < b.x + b.w) return NOW[this.theme].v
    return this.c
  }
  get mark() {
    return MARKS[this.kind == "house" ? "agent" : "code"]
  }
  /** One still picture: everything stands where it is, at its full size and colour. */
  settle() {
    const brain = this.brain
    this.brain = null
    this.update(0)
    this.brain = brain
    this.r.set(this.tr)
    this.q.set(this.tq)
    this.draw()
  }
  size(w, h) {
    if (w < 2 || h < 2) return
    this.w = w
    this.h = h
    this.ink.size(w, h)
    const G = this.o.gap
    this.nx = Math.ceil(w / G) + 1
    this.ny = Math.ceil(h / G) + 1
    this.ox = (w - (this.nx - 1) * G) / 2
    this.oy = (h - (this.ny - 1) * G) / 2
    const n = this.nx * this.ny
    this.r = new Float32Array(n)
    this.q = new Float32Array(n * 3)
    this.tr = new Float32Array(n)
    this.tq = new Float32Array(n * 3)
    this.edge = null
    this.m = new Float32Array(n).fill(1)
    this.free = new Float32Array(n).fill(1)
    const c = this.c.rest
    // On a fine grid only every second dot rests, so that the ground stays calm and the animal is still made of small ones.
    const step = Math.max(1, Math.round(8 / G))
    this.rest = new Float32Array(n)
    for (let i = 0; i < n; i++) if ((i % this.nx) % step === 0 && Math.floor(i / this.nx) % step === 0) this.rest[i] = this.base()
    for (let i = 0; i < n; i++) {
      this.r[i] = this.rest[i]
      this.q[i * 3] = c[0]
      this.q[i * 3 + 1] = c[1]
      this.q[i * 3 + 2] = c[2]
    }
    this.setClear(this.clear, this.rooms)
    if (!this.g) this.g = new Gecko(w * 0.3, h * 0.5, this.o.k, 0)
  }
  base() {
    return (this.o.gap < 6 ? 0.8 : this.o.gap * 0.105) * this.o.rest
  }
  // how much of the lamp is left behind words
  behind = 0.45
  // Where the words stand, line by line: behind them everything is drawn softer, and still seen. `rooms` are the blocks they
  // stand in. The animal keeps out of those when it looks for a place, but nothing that lies there looks any different.
  setClear(lines, rooms = lines) {
    this.clear = lines
    this.rooms = rooms
    if (!this.m) return
    this.shade(this.m, lines, SOFT[this.theme], 26)
    this.shade(this.free, rooms, 0.13, 22)
  }
  shade(m, rects, least, reach) {
    const G = this.o.gap
    m.fill(1)
    for (const r of rects) {
      const i0 = Math.max(0, Math.floor((r.x - reach - this.ox) / G)),
        i1 = Math.min(this.nx - 1, Math.ceil((r.x + r.w + reach - this.ox) / G)),
        j0 = Math.max(0, Math.floor((r.y - reach - this.oy) / G)),
        j1 = Math.min(this.ny - 1, Math.ceil((r.y + r.h + reach - this.oy) / G))
      for (let j = j0; j <= j1; j++)
        for (let i = i0; i <= i1; i++) {
          const x = this.ox + i * G,
            y = this.oy + j * G,
            d = Math.hypot(Math.max(r.x - x, 0, x - r.x - r.w), Math.max(r.y - y, 0, y - r.y - r.h)),
            n = j * this.nx + i
          if (d < reach) m[n] = Math.min(m[n], least + (1 - least) * ss(0, reach, d))
        }
    }
  }
  // How much of its own light a dot keeps: all of it on open ground, next to none behind a line of words.
  lit(seen) {
    const least = SOFT[this.theme]
    return 0.1 + 0.9 * clamp((seen - least) / (1 - least), 0, 1)
  }
  at(m, x, y) {
    const G = this.o.gap,
      i = clamp(Math.round((x - this.ox) / G), 0, this.nx - 1),
      j = clamp(Math.round((y - this.oy) / G), 0, this.ny - 1)
    return m[j * this.nx + i]
  }
  maskAt(x, y) {
    return this.at(this.m, x, y)
  }
  freeAt(x, y) {
    return this.at(this.free, x, y)
  }
  wave(x, y, a = 1, c = "mid", sp = 340, R = 420, w = 26) {
    this.waves.push({ x, y, a, c, sp, R, w, t: 0 })
    if (this.waves.length > 16) this.waves.shift()
  }
  bug(x, y, kind = "ant") {
    const b = { x, y, h: rnd(0, TAU), kind, t: rnd(0, 9), v: 0, go: rnd(0.2, 1), s: 0, in: 0, suck: 0 }
    this.bugs.push(b)
    this.wave(x, y, 0.55, "bug", 150, 70, 16)
    return b
  }
  // the tail comes off: its dots go their own way
  drop() {
    const g = this.g,
      G = this.o.gap,
      c = this.c
    for (let j = 0, i = 0; j < this.ny; j++)
      for (let e = 0; e < this.nx; e++, i++) {
        if (this.r[i] < G * 0.2) continue
        const x = this.ox + e * G,
          y = this.oy + j * G,
          b = this.body(x, y, g)
        if (b && b.u > 11.2 && b.leg == 0)
          this.bits.push({
            x,
            y,
            r: this.r[i],
            c: [this.q[i * 3], this.q[i * 3 + 1], this.q[i * 3 + 2]],
            u: b.u,
            t: 0,
            vx: 0,
            vy: 0,
            a: g.h,
            p: rnd(0, TAU),
          })
      }
    g.tail = 0
    g.puff = 1
  }
  body(x, y, g) {
    const W0 = WID[this.kind],
      k = g.k,
      p = g.p,
      end = 10.4 + (NJ - 11.4) * clamp(g.tail, 0, 1)
    let best = 1e9,
      U = 0,
      V = 0,
      W = 1,
      nx = 0,
      ny = 0
    for (let i = 0; i < NJ - 1 && i < end; i++) {
      const a = p[i],
        b = p[i + 1],
        vx = b.x - a.x,
        vy = b.y - a.y,
        q = clamp(((x - a.x) * vx + (y - a.y) * vy) / (vx * vx + vy * vy), 0, Math.min(1, end - i)),
        X = a.x + vx * q,
        Y = a.y + vy * q,
        dx = x - X,
        dy = y - Y,
        d = Math.sqrt(dx * dx + dy * dy)
      let w = lerp(W0[i], W0[i + 1], q)
      if (g.tail < 1 && i + q > 9.5) w *= ss(end + 0.6, end - 1.6, i + q) * 0.75 + 0.25
      w *= k * (1 + 0.1 * g.puff * Math.sin(Math.min(1, (i + q) / 6) * Math.PI) - (g.low || 0) * 0.05)
      const s = d - w
      if (s < best) {
        best = s
        U = i + q
        W = w
        const l = Math.sqrt(vx * vx + vy * vy)
        V = (dx * vy - dy * vx) / l / w
        nx = dx / w
        ny = dy / w
      }
    }
    // a rounder nose
    {
      const dx = x - (g.x + Math.cos(g.h) * 1.6 * k),
        dy = y - (g.y + Math.sin(g.h) * 1.6 * k),
        w = 8.2 * k,
        s = Math.hypot(dx, dy) - w
      if (s < best) {
        best = s
        U = 0
        V = 0
        W = w
        nx = dx / w
        ny = dy / w
      }
    }
    let leg = 0
    for (let n = 0; n < 4; n++) {
      const L = g.L[n]
      for (let i = 0; i < 2; i++) {
        const ax = L[i * 2],
          ay = L[i * 2 + 1],
          bx = i ? g.f[n].x : L[2],
          by = i ? g.f[n].y : L[3],
          vx = bx - ax,
          vy = by - ay,
          q = clamp(((x - ax) * vx + (y - ay) * vy) / (vx * vx + vy * vy || 1), 0, 1),
          dx = x - ax - vx * q,
          dy = y - ay - vy * q,
          w = (i ? lerp(3.1, 2.2, q) : lerp(4.3, 3.1, q)) * k,
          s = Math.sqrt(dx * dx + dy * dy) - w
        if (s < best - 1.2 * k) {
          best = s
          W = w
          nx = dx / w
          ny = dy / w
          leg = 1
          U = n < 2 ? SH : HI
          V = 2
        }
      }
    }
    return best < this.o.gap * 0.62 ? { d: best, u: U, v: V, w: W, nx, ny, leg } : null
  }
  update(dt) {
    const o = this.o,
      G = o.gap,
      g = this.g,
      c = this.c,
      N = this.nx * this.ny
    this.t += dt
    if (!this.r) return
    if (this.brain) this.brain(dt)
    g.step(dt, (f) => {
      if (o.prints) {
        if (!this.prints.some((p) => p.t < 5 && Math.hypot(p.x - f.x, p.y - f.y) < 15 * g.k))
          this.prints.push({ x: f.x, y: f.y, a: f.a, side: f.side, t: 0, k: g.k, m: this.maskAt(f.x, f.y) })
        if (this.prints.length > 44) this.prints.shift()
      }
      if (g.v > 20 * g.k || Math.random() < 0.3) this.wave(f.x, f.y, 0.3, "mid", 170, 64, 13)
    })
    g.L = g.f.map((f) => g.limb(f))
    const tr = this.tr,
      tq = this.tq,
      b0 = this.rest,
      R = c.rest
    for (let i = 0; i < N; i++) {
      tr[i] = b0[i]
      tq[i * 3] = R[0]
      tq[i * 3 + 1] = R[1]
      tq[i * 3 + 2] = R[2]
    }
    const S = Math.max(1, Math.round(8 / G))
    const edge = (this.edge ??= new Uint8Array(N))
    if (this.bands.length) edge.fill(0)
    for (const b of this.bands) {
      const P = NOW[this.theme].v
      const [e0, e1] = [Math.max(0, Math.ceil((b.x - this.ox) / G)), Math.min(this.nx - 1, Math.floor((b.x + b.w - this.ox) / G))]
      const [j0, j1] = [Math.max(0, Math.ceil((b.y - S * G * EDGE.length - this.oy) / G)), Math.min(this.ny - 1, Math.floor((b.y + b.h + S * G * EDGE.length - this.oy) / G))]
      for (let j = j0; j <= j1; j++) {
        const y = this.oy + j * G
        const out = y < b.y ? b.y - y : y > b.y + b.h ? y - b.y - b.h : -1
        if (out >= 0 && j % S) continue
        const c = out < 0 ? P.rest : P.bg
        for (let e = e0; e <= e1; e++) {
          if (out >= 0 && e % S) continue
          const i = j * this.nx + e
          if (out >= 0) edge[i] = 1
          if (out >= 0) tr[i] = Math.max(tr[i], EDGE[Math.floor(out / (S * G))] ?? 0)
          tq[i * 3] = c[0]
          tq[i * 3 + 1] = c[1]
          tq[i * 3 + 2] = c[2]
        }
      }
    }
    if (this.under) this.under(dt)
    const cell = (x, y, rad, fn) => {
      const x0 = Math.max(0, Math.ceil((x - rad - this.ox) / G)),
        x1 = Math.min(this.nx - 1, Math.floor((x + rad - this.ox) / G)),
        y0 = Math.max(0, Math.ceil((y - rad - this.oy) / G)),
        y1 = Math.min(this.ny - 1, Math.floor((y + rad - this.oy) / G))
      for (let j = y0; j <= y1; j++) for (let e = x0; e <= x1; e++) fn(j * this.nx + e, this.ox + e * G, this.oy + j * G)
    }
    const tint = (i, k, a) => {
      tq[i * 3] += (k[0] - tq[i * 3]) * a
      tq[i * 3 + 1] += (k[1] - tq[i * 3 + 1]) * a
      tq[i * 3 + 2] += (k[2] - tq[i * 3 + 2]) * a
    }
    if (o.cursor && this.mx > -500)
      cell(this.mx, this.my, 92, (i, x, y) => {
        const a = 1 - Math.hypot(x - this.mx, y - this.my) / 92
        if (a > 0) {
          tr[i] += G * 0.13 * a * a
          tint(i, this.on(x, y).mid, 0.42 * a * a)
        }
      })
    for (const l of this.lamps || []) {
      const f = l.on == null ? 1 : l.on
      cell(l.x, l.y, l.r, (i, x, y) => {
        const d = Math.hypot(x - l.x, y - l.y) / l.r,
          a = Math.pow(1 - d, 1.7) * f * (0.94 + 0.06 * Math.sin(this.t * 2.1 + d * 5))
        // The edge of the band keeps its colour, and the light stays on it.
        if (a > 0 && !(this.bands.length && (edge[i] || this.on(x, y) === c))) {
          const seen = this.behind + (1 - this.behind) * this.m[i]
          tr[i] += G * 0.27 * a * seen
          tint(i, this.on(x, y).lamp, Math.min(0.95, a * 1.5) * seen)
        }
      })
    }
    for (const w of this.waves) {
      w.t += dt
      const q = w.t * w.sp,
        f = 1 - q / w.R
      if (f <= 0) {
        w.dead = 1
        continue
      }
      const A = w.a * f * f
      cell(w.x, w.y, q + w.w, (i, x, y) => {
        const d = Math.abs(Math.hypot(x - w.x, y - w.y) - q)
        if (d < w.w && !edge[i]) {
          const a = A * (1 - d / w.w)
          const left = 0.35 + 0.65 * this.m[i]
          tr[i] += G * 0.3 * a * left
          tint(i, this.on(x, y)[w.c], Math.min(1, a * 1.25) * left)
        }
      })
    }
    this.waves = this.waves.filter((w) => !w.dead)
    for (const b of this.bugs) {
      const s = b.s * (1 - b.suck) * (0.75 + 0.25 * Math.sin(b.t * 5))
      cell(b.x, b.y, 44, (i, x, y) => {
        const a = 1 - Math.hypot(x - b.x, y - b.y) / 44
        if (a > 0) {
          tr[i] += G * 0.12 * a * s
          tint(i, c.bug, 0.55 * a * a * s)
        }
      })
    }
    for (const s of this.signs || []) {
      s.t += dt
      const e = s.in ? ss(0, s.in, s.t) * (1 - ss(s.in + s.hold, s.in + s.hold + s.out, s.t)) : 1
      s.e = e
      if (s.in && s.t > s.in + s.hold + s.out) {
        s.dead = 1
        continue
      }
      this.mark.big.forEach(([u, v, q]) => {
        const d0 = Math.hypot(u, v) / 46,
          a = clamp(e * 1.9 - d0 * 0.9, 0, 1)
        if (a <= 0) return
        const X = s.x + u * s.s,
          Y = s.y + v * s.s,
          Q = q * s.s * (0.7 + 0.3 * a)
        cell(X, Y, Q + G, (i, x, y) => {
          const d = Math.hypot(x - X, y - Y) - Q,
            o = ss(G * 0.55, -G * 0.4, d) * a * (s.a || 1)
          if (o > 0) {
            tr[i] = Math.max(tr[i], lerp(tr[i], G * 0.47, o * (0.3 + 0.7 * this.m[i])))
            tint(i, lerp3(c.lo, c.mid, clamp(0.75 - ((y - Y) / Q) * 0.5, 0, 1)), o)
          }
        })
      })
    }
    if (this.signs) this.signs = this.signs.filter((s) => !s.dead)
    // the body
    const br = g.curl > 0.3 ? 1 + Math.sin(this.t * 1.7) * 0.13 * g.curl : 1
    let ax = 1e9,
      ay = 1e9,
      bx = -1e9,
      by = -1e9
    for (const p of g.p) {
      ax = Math.min(ax, p.x)
      ay = Math.min(ay, p.y)
      bx = Math.max(bx, p.x)
      by = Math.max(by, p.y)
    }
    const pad = 30 * g.k,
      mx = (ax + bx) / 2,
      my = (ay + by) / 2,
      rad = Math.max(bx - ax, by - ay) / 2 + pad
    cell(mx, my, rad, (i, x, y) => {
      const e = this.body(x, y, g)
      if (!e) return
      const cov = ss(G * 0.6, -G * 0.25, e.d)
      if (cov <= 0) return
      const dep = clamp(-e.d / e.w, 0, 1),
        sh = clamp(0.5 - (e.nx * 0.55 + e.ny * 0.83) * 0.62, 0, 1),
        m = this.m[i] * g.glow
      let A
      const P = this.on(x, y),
        lo = P.lo,
        mid = P.mid,
        hi = P.hi,
        z = sh * 0.75 + dep * 0.32
      A =
        z < 0.5
          ? [lerp(lo[0], mid[0], z * 2), lerp(lo[1], mid[1], z * 2), lerp(lo[2], mid[2], z * 2)]
          : [lerp(mid[0], hi[0], z * 2 - 1), lerp(mid[1], hi[1], z * 2 - 1), lerp(mid[2], hi[2], z * 2 - 1)]
      if (!e.leg) {
        const s = SKIN[this.kind](e.u, e.v, e.w / g.k)
        if (s > 0) for (let n = 0; n < 3; n++) A[n] = lerp(A[n], P.spot[n], s)
      }
      const r = G * lerp(0.2, 0.49, Math.pow(dep, 0.55)) * cov * br
      // Behind words it is calmer and still whole: the dots keep most of their size and wear the tone next to the ground, so that
      // the words over them can be read as well as everywhere else.
      A = lerp3(lo, A, this.lit(this.m[i]))
      // On the edge of the band it is made of its own dots, not of the large ones there.
      if (edge[i]) tr[i] = lerp(tr[i], r, cov)
      else tr[i] = Math.max(tr[i] * (1 - cov * m), lerp(b0[i], r, (0.5 + 0.5 * this.m[i]) * g.glow))
      tint(i, A, cov * (0.22 * g.glow + 0.78 * m))
    })
    // rise quickly, fade slowly
    const up = 1 - Math.exp(-dt * 30),
      dn = 1 - Math.exp(-dt * 9),
      uc = 1 - Math.exp(-dt * 75),
      r = this.r,
      q = this.q
    for (let i = 0; i < N; i++) {
      const s = tr[i] > r[i] ? up : dn
      r[i] += (tr[i] - r[i]) * s
      const n = i * 3,
        s2 = tr[i] > this.base() * 1.6 ? uc : dn
      q[n] += (tq[n] - q[n]) * s2
      q[n + 1] += (tq[n + 1] - q[n + 1]) * s2
      q[n + 2] += (tq[n + 2] - q[n + 2]) * s2
    }
    for (const p of this.prints) p.t += dt
    this.prints = this.prints.filter((p) => p.t < (o.life || 8))
    for (const b of this.bits) {
      b.t += dt
      const w = Math.max(0, 1 - b.t / 1.7)
      b.wx = -Math.sin(b.a) * Math.sin(b.t * 21 - b.u * 0.9) * (b.u - 10) * 1.5 * w
      b.wy = Math.cos(b.a) * Math.sin(b.t * 21 - b.u * 0.9) * (b.u - 10) * 1.5 * w
      if (b.t > 1.5) {
        b.vx += Math.cos(b.p) * 60 * dt
        b.vy += Math.sin(b.p) * 60 * dt
        b.x += b.vx * dt
        b.y += b.vy * dt
      }
    }
    this.bits = this.bits.filter((b) => b.t < 3.2)
    for (const b of this.bugs) this.crawl(b, dt)
    this.bugs = this.bugs.filter((b) => b.suck < 1)
  }
  crawl(b, dt) {
    b.t += dt
    b.s = Math.min(1, b.s + dt * 3)
    if (b.suck || b.still) {
      b.v = 0
      return
    }
    b.go -= dt
    if (b.go < 0) {
      b.go = b.run ? rnd(0.5, 1.4) : rnd(0.6, 1.8)
      b.run = !b.run
      b.dh = rnd(-1.4, 1.4)
    }
    b.v = lerp(b.v, b.run ? 46 : 0, 1 - Math.pow(0.001, dt))
    if (b.run) b.h += b.dh * dt
    const M = 36
    if (b.x < M || b.x > this.w - M || b.y < M || b.y > this.h - M)
      b.h += clamp(norm(Math.atan2(this.h / 2 - b.y, this.w / 2 - b.x) - b.h), -5 * dt, 5 * dt)
    b.x = clamp(b.x + Math.cos(b.h) * b.v * dt, 12, this.w - 12)
    b.y = clamp(b.y + Math.sin(b.h) * b.v * dt, 12, this.h - 12)
    b.w = (b.w || 0) + b.v * dt * 0.34
  }
  foot(x, y, a, side, s, c, al, grow = 1, fold = 1, big = true) {
    const I = this.ink,
      M = big ? this.mark.big : this.mark.small,
      A = a + Math.PI / 2,
      co = Math.cos(A),
      si = Math.sin(A)
    for (let n = 0; n < M.length; n++) {
      let [u, v, r] = M[n]
      u *= side * fold
      if (fold < 1) v = v * (0.75 + 0.25 * fold) - (1 - fold) * 6
      I.dot(x + (u * co - v * si) * s, y + (u * si + v * co) * s, r * s * (n ? grow : 1), c, al)
    }
  }
  draw() {
    const I = this.ink,
      G = this.o.gap,
      c = this.c,
      g = this.g,
      n = this.nx
    if (!this.r || !g.L) return
    const hide = []
    const k = g.k,
      fs = k * 0.205,
      small = fs * 45 < 15
    for (const f of g.f) hide.push([f.x, f.y, fs * 44])
    for (let j = 0, i = 0; j < this.ny; j++)
      for (let e = 0; e < n; e++, i++) {
        const x = this.ox + e * G,
          y = this.oy + j * G
        let r = this.r[i]
        if (r < G * 0.24 && g.glow > 0.3)
          for (const h of hide) {
            const dx = x - h[0],
              dy = y - h[1]
            if (dx * dx + dy * dy < h[2] * h[2]) {
              r *= 0.25
              break
            }
          }
        const q = i * 3
        I.dot(x, y, r, [this.q[q], this.q[q + 1], this.q[q + 2]], 1)
      }
    const life = this.o.life || 8
    for (const p of this.prints) {
      const P = this.on(p.x, p.y)
      const a = Math.min(1, p.t * 6) * Math.pow(1 - p.t / life, 1.4) * 0.42 * (0.25 + 0.75 * p.m)
      this.foot(p.x, p.y, p.a, p.side, p.k * 0.205, P.print, a, 0.86, 1, !small)
    }
    for (const f of g.f) {
      const l = f.s < 1 ? Math.sin(f.s * Math.PI) : 0,
        // Its toes may reach over a line that the foot itself stands beside.
        toe = 9 * g.k,
        seen = Math.min(...[[0, 0], [0, -toe], [0, toe], [-toe, 0], [toe, 0]].map(([x, y]) => this.maskAt(f.x + x, f.y + y))),
        m = (0.16 + 0.84 * seen) * g.glow,
        P = this.on(f.x, f.y)
      this.foot(
        f.x,
        f.y,
        f.a,
        f.side,
        fs * (1 + 0.1 * l),
        lerp3(P.lo, lerp3(P.mid, P.hi, 0.45), this.lit(seen)),
        m,
        (1 - 0.26 * l) * (1 + 0.26 * Math.sin(f.sq * Math.PI) * f.sq),
        1 - 0.42 * l,
        !small,
      )
    }
    for (const b of this.bits) I.dot(b.x + (b.wx || 0), b.y + (b.wy || 0), b.r * (1 - ss(1.4, 3.1, b.t)), b.c, 1 - ss(2, 3.2, b.t))
    for (const b of this.bugs) this.insect(b)
    if (g.tongue > 0.5) {
      const [x, y] = g.snout(0),
        L = g.tongue * k,
        st = 3.4 * k,
        m = Math.max(1, Math.round(L / st)),
        h = g.tongueA == null ? g.h : g.tongueA
      for (let i = 1; i <= m; i++)
        I.dot(x + (Math.cos(h) * L * i) / m, y + (Math.sin(h) * L * i) / m, (i == m ? 1.9 : 1.05) * k, c.tongue, 1)
    }
    this.after && this.after(I)
    I.show(c.bg, this.bands)
  }
  // an insect is made like a toe: a few dots in a row, legs that step three and three
  insect(b) {
    const I = this.ink,
      c = this.c.bug,
      s = b.s * (1 - b.suck) * (b.size || 1),
      co = Math.cos(b.h),
      si = Math.sin(b.h),
      P = (u, v, r, a = 1) => I.dot(b.x + (u * co - v * si) * s, b.y + (u * si + v * co) * s, r * s, c, a)
    const w = b.w || 0
    for (let i = 0; i < 3; i++)
      for (const d of [1, -1]) {
        const ph = Math.sin(w * 3 + (i % 2 ? Math.PI : 0) + (d > 0 ? Math.PI : 0)),
          x = (i - 1) * 4.6 + 1,
          z = ph * 2.4
        P(x + z * 0.45, d * 6.8, 1.2, 0.95)
        P(x + (i - 1) * 1.6 + z, d * 10.6, 1.5, 0.95)
      }
    P(12.5, 2.2, 0.9, 0.9)
    P(12.5, -2.2, 0.9, 0.9)
    P(15.6 + Math.sin(b.t * 7) * 0.6, 4, 1.15, 0.9)
    P(15.6 - Math.sin(b.t * 7) * 0.6, -4, 1.15, 0.9)
    P(-9.8, 0, 5)
    P(0, 0, 3.8)
    P(8, 0, 3.1)
  }
}

// ===== what it does, and when =====
// roam: a dash, then a pause, as geckos move. work: beside the line the agent is on. hunt, alarm, done, sleep.
const u0 = (l) => l.w.g.k / 2.3
class Life {
  constructor(w) {
    this.w = w
    w.brain = (dt) => this.tick(dt)
    this.mode = "roam"
    this.t = 0
    this.wait = 0.6
    this.eyes = null
    this.idle = 0
    this.hunt = null
    this.zz = []
  }
  get g() {
    return this.w.g
  }
  get u() {
    return this.w.g.k / 2.3
  }
  set(m, a) {
    this.mode = m
    this.t = 0
    this.wait = 0
    this.el = a || null
    this.hunt = null
    const g = this.g
    g.curlT = 0
    g.glowT = 1
    g.twitch = 0
    g.low = 0
    g.tongue = 0
    this.step = 0
    this.placed = false
    this.sat = 0
    this.path = null
    this.goal = null
    g.goal = null
  }
  // a place with no words on it, not too near and not too far
  free(o = {}) {
    const w = this.w,
      g = this.g,
      M = Math.min(70 * this.u, w.w * 0.16)
    let best = null,
      bs = -1e9
    for (let i = 0; i < 46; i++) {
      const x = rnd(M, w.w - M),
        y = rnd(M * 0.8, w.h - M * 0.8),
        d = Math.hypot(x - g.x, y - g.y),
        m =
          (w.freeAt(x, y) + w.freeAt(x - 40 * this.u, y) + w.freeAt(x + 40 * this.u, y) + w.freeAt((x + g.x) / 2, (y + g.y) / 2) * 0.6) /
          3.6,
        turn = Math.abs(norm(Math.atan2(y - g.y, x - g.x) - g.h))
      if (
        (w.solid || []).some(
          (r) => x > r.x - 46 * this.u && x < r.x + r.w + 46 * this.u && y > r.y - 40 * this.u && y < r.y + r.h + 40 * this.u,
        )
      )
        continue
      let s = m * 3 - Math.abs(d - (o.far ? w.w * 0.5 : 210 * this.u)) / (o.far ? 380 : 260) / this.u - turn * 0.42 + Math.random() * 0.5
      // It lives in the band, when there is one.
      if (w.bands.some((b) => x > b.x && x < b.x + b.w && y > b.y + 24 && y < b.y + b.h - 24)) s += 1.6
      if (o.from) s += Math.hypot(x - o.from.x, y - o.from.y) / 260
      if (s > bs) {
        bs = s
        best = { x, y }
      }
    }
    return best || { x: rnd(M, w.w - M), y: w.h - M * 0.8 }
  }
  beside(r) {
    const w = this.w,
      u = this.u,
      g = this.g,
      o = [
        { x: r.x - 46 * u, y: r.y + r.h / 2 + 4, f: 0 },
        { x: r.x + r.w + 74 * u, y: r.y + r.h / 2 + 10, f: Math.PI },
      ]
    let b = null,
      bs = -1e9
    for (const p of o) {
      if (p.x < 34 * u || p.x > w.w - 34 * u) continue
      const q = (n) => {
        const x = p.x - Math.cos(p.f) * n * u,
          y = p.y
        return x < 0 || x > w.w ? 0 : w.freeAt(x, y) * 0.5 + w.freeAt(x, y - 34 * u) * 0.25 + w.freeAt(x, y + 34 * u) * 0.25
      }
      const s = w.freeAt(p.x, p.y) + q(70) * 1.6 + q(150) * 1.6 + q(210) - Math.hypot(p.x - g.x, p.y - g.y) / 1100
      if (s > bs) {
        bs = s
        b = p
      }
    }
    return b || { x: clamp(r.x + r.w * 0.5, 60 * u, w.w - 60 * u), y: Math.min(w.h - 50 * u, r.y + r.h + 52 * u), f: -Math.PI / 2 }
  }
  // the way there: straight, or by the corners of whatever is written on the screen
  route(p, sp, o = {}) {
    const w = this.w,
      g = this.g,
      u = this.u,
      m = 40 * u,
      O = (w.solid || []).map((r) => ({ a: r.x - m, b: r.y - m, c: r.x + r.w + m, d: r.y + r.h + m })),
      inn = (q, r) => q.x > r.a && q.x < r.c && q.y > r.b && q.y < r.d,
      cut = (s, t) =>
        O.some((r) => {
          if ((inn(s, r) && !s.k) || (inn(t, r) && !t.k)) return false
          let a = 0,
            b = 1
          const dx = t.x - s.x,
            dy = t.y - s.y
          for (const [q, v] of [
            [-dx, s.x - r.a - 1],
            [dx, r.c - 1 - s.x],
            [-dy, s.y - r.b - 1],
            [dy, r.d - 1 - s.y],
          ]) {
            if (Math.abs(q) < 1e-6) {
              if (v < 0) return false
            } else {
              const z = v / q
              if (q < 0) a = Math.max(a, z)
              else b = Math.min(b, z)
            }
          }
          return a < b
        })
    const goal = { x: p.x, y: p.y },
      N = [{ x: g.x, y: g.y }, goal]
    if (p.f != null) {
      const e = { x: clamp(p.x - Math.cos(p.f) * 64 * u, 20, w.w - 20), y: clamp(p.y - Math.sin(p.f) * 64 * u, 20, w.h - 20), k: 1 }
      N[1] = e
      e.last = goal
    }
    for (const r of O)
      for (const [x, y] of [
        [r.a, r.b],
        [r.c, r.b],
        [r.a, r.d],
        [r.c, r.d],
      ])
        if (x > 16 * u && y > 30 * u && x < w.w - 16 * u && y < w.h - 16 * u) N.push({ x, y, k: 1 })
    const D = N.map(() => 1e9),
      from = [],
      seen = []
    D[0] = 0
    for (;;) {
      let b = -1
      for (let i = 0; i < N.length; i++) if (!seen[i] && D[i] < 1e9 && (b < 0 || D[i] < D[b])) b = i
      if (b < 0 || b == 1) break
      seen[b] = 1
      for (let i = 1; i < N.length; i++) {
        if (seen[i]) continue
        const c = cut(N[b], N[i]) ? 3.2 : 1,
          d = D[b] + Math.hypot(N[i].x - N[b].x, N[i].y - N[b].y) * c
        if (d < D[i]) {
          D[i] = d
          from[i] = b
        }
      }
    }
    const P = []
    for (let i = 1; i; i = from[i]) P.unshift(N[i])
    if (N[1].last) P.push(goal)
    this.path = P
    this.sp = sp
    this.next()
  }
  next() {
    const p = this.path && this.path.shift()
    if (!p) return false
    this.goal = this.g.goal = { x: p.x, y: p.y, speed: this.sp * this.u, near: this.path.length ? (26 * this.u * 2.3) / 2 : null }
    this.g.got = false
    return true
  }
  arrived() {
    if (!this.g.got) return false
    return !(this.path && this.path.length && this.next())
  }
  look(x, y, dt, neck = 1) {
    const g = this.g,
      dx = x - g.x,
      dy = y - g.y
    if (neck && g.base) g.yawT = clamp(norm(Math.atan2(dy, dx) - g.base.h), -0.62, 0.62)
  }
  tick(dt) {
    const w = this.w,
      g = this.g,
      u = this.u
    this.t += dt
    if (g.tail < 1 && this.grow !== false && (this.cut = (this.cut || 0) + dt) > 3) g.tail = Math.min(1, g.tail + dt * 0.2)
    if (g.tail >= 1) this.cut = 0
    for (const z of this.zz) z.t += dt
    this.zz = this.zz.filter((z) => z.t < 3.4)
    if (w.bugs.length && this.mode != "alarm") return this.chase(dt)
    this.hunt = null
    g.twitch = lerp(g.twitch, 0, 0.1)
    g.low = 0
    if (this.mode == "roam") return this.roam(dt)
    if (this.mode == "work") return this.work(dt)
    if (this.mode == "alarm") return this.alarm(dt)
    if (this.mode == "done") return this.done(dt)
    if (this.mode == "sleep") return this.sleep(dt)
  }
  rest(dt) {
    const w = this.w,
      g = this.g
    this.idle -= dt
    if (this.idle < 0) {
      this.idle = rnd(0.7, 2)
      const a = g.h + rnd(-1, 1)
      this.eyes = { x: g.x + Math.cos(a) * 200, y: g.y + Math.sin(a) * 200 }
    }
    const near = w.o.cursor && Math.hypot(w.mx - g.x, w.my - g.y) < 330 * this.u,
      e = near ? { x: w.mx, y: w.my } : this.eyes
    if (e) this.look(e.x, e.y, dt)
  }
  roam(dt) {
    const g = this.g
    if (!this.goal || this.arrived()) {
      this.wait -= dt
      g.goal = null
      if (this.wait < 0) {
        this.route(this.free(), rnd(170, 300))
        this.wait = rnd(1.1, 3.6)
      } else this.rest(dt)
    } else {
      g.goal = this.goal
      this.look(this.goal.x, this.goal.y, dt, 0)
    }
  }
  go(p, sp) {
    this.route(p, sp)
    this.placed = true
  }
  work(dt) {
    const g = this.g,
      r = this.el && this.el()
    if (!r) return this.roam(dt)
    if (!this.placed) {
      const b = this.beside(r)
      if (
        g.v < 8 * g.k &&
        Math.hypot(b.x - g.x, b.y - g.y) < 118 * u0(this) &&
        Math.abs(norm(Math.atan2(r.y + r.h / 2 - g.y, r.x + r.w * 0.6 - g.x) - g.h)) < 1.15
      ) {
        this.placed = true
        this.sat = 1
      } else this.go(b, 270)
    }
    if (this.sat || this.arrived()) {
      this.sat = 1
      g.goal = null
      this.look(r.x + r.w * 0.4 + Math.sin(this.t * 1.6) * r.w * 0.35, r.y + r.h / 2, dt)
    } else this.look(this.goal.x, this.goal.y, dt, 0)
  }
  chase(dt) {
    const w = this.w,
      g = this.g,
      k = g.k,
      b = w.bugs.reduce((a, c) => (Math.hypot(c.x - g.x, c.y - g.y) < Math.hypot(a.x - g.x, a.y - g.y) && !a.still ? c : a)),
      H = this.hunt && this.hunt.b == b ? this.hunt : (this.hunt = { b, p: "stalk", t: 0 })
    H.t += dt
    g.curlT = 0
    g.glowT = 1
    const dx = b.x - g.x,
      dy = b.y - g.y,
      D = Math.hypot(dx, dy),
      A = Math.atan2(dy, dx),
      R = 33 * k
    this.look(b.x, b.y, dt)
    if (H.p == "stalk") {
      const near = D < R * 2.6
      if ((D < R * 1.7 && H.t > 0.4) || H.t > 6) b.still = 1
      g.goal = { x: b.x - Math.cos(A) * R * 0.8, y: b.y - Math.sin(A) * R * 0.8, speed: (near ? 95 : 300) * this.u, near: 5 * k }
      g.twitch = near ? 0.5 : 0
      if (D < R * 1.12 && Math.abs(norm(A - g.h)) < 0.62) {
        H.p = "crouch"
        H.t = 0
        b.still = 1
      } else if (D < R * 0.62) {
        g.goal = { x: g.x - Math.cos(g.h) * 9 * k, y: g.y - Math.sin(g.h) * 9 * k, speed: 10 }
        if (H.t > 1) {
          H.p = "crouch"
          H.t = 0
          b.still = 1
        }
      }
    } else if (H.p == "crouch") {
      g.goal = null
      g.twitch = 1
      g.low = 1
      if (H.t > 0.46) {
        H.p = "strike"
        H.t = 0
        g.tongueA = A
        H.len = D / k - 7
      }
    } else if (H.p == "strike") {
      g.goal = null
      g.twitch = 0
      g.low = 0
      const [sx, sy] = g.snout()
      g.tongueA = Math.atan2(b.y - sy, b.x - sx)
      if (H.x == null) {
        H.x = b.x
        H.y = b.y
        H.len = Math.hypot(b.x - sx, b.y - sy) / k
      }
      if (H.t < 0.075) g.tongue = (H.len * H.t) / 0.075
      else {
        if (!H.hit) {
          H.hit = 1
          w.wave(b.x, b.y, 0.8, "bug", 260, 130, 18)
        }
        const e = clamp((H.t - 0.1) / 0.13, 0, 1)
        g.tongue = H.len * (1 - e)
        b.x = lerp(H.x, sx, e)
        b.y = lerp(H.y, sy, e)
        b.suck = e * 0.55
        if (e >= 1) {
          b.suck = 1
          g.tongue = 0
          g.tongueA = null
          g.puff = 1
          this.chew = 0.9
          w.wave(g.x, g.y, 0.5, "mid", 240, 150, 20)
          this.goal = null
          this.placed = false
          this.wait = 1.2
          this.hunt = null
          this.onEat && this.onEat()
        }
      }
    }
  }
  alarm(dt) {
    const w = this.w,
      g = this.g,
      r = this.el && this.el()
    const c = r ? { x: r.x + r.w / 2, y: r.y + r.h / 2 } : { x: w.w / 2, y: w.h / 2 }
    if (this.step == 0) {
      this.step = 1
      w.wave(c.x, c.y, 1.25, "spot", 620, Math.max(w.w, w.h) * 0.8, 44)
      this.tt = 0.18 + Math.hypot(c.x - g.x, c.y - g.y) / 620
      g.goal = null
    }
    if (this.step == 1) {
      this.look(c.x, c.y, dt)
      if (this.t > this.tt) {
        this.step = 2
        w.drop()
        this.cut = 0
        this.go(this.free({ far: 1, from: c }), 430)
      }
    }
    if (this.step == 2) {
      if (this.arrived()) {
        this.step = 3
        g.goal = null
        this.wait = 0
      } else {
        g.goal = this.goal
        this.look(this.goal.x, this.goal.y, dt, 0)
      }
    }
    if (this.step == 3) {
      this.look(c.x, c.y, dt)
      this.wait += dt
      g.twitch = 0
      if (this.wait > 1.5 && r) {
        this.step = 4
        this.go(this.beside(r), 130)
      }
    }
    if (this.step == 4) {
      if (this.arrived()) g.goal = null
      this.look(c.x, c.y, dt)
    }
  }
  done(dt) {
    const w = this.w,
      g = this.g
    if (this.step == 0) {
      this.step = 1
      g.goal = null
      w.signs = [{ x: w.w / 2, y: w.h * 0.46, s: Math.min(w.w, w.h) / 112, t: 0, in: 0.75, hold: 0.7, out: 0.9 }]
      w.wave(w.w / 2, w.h * 0.46, 0.8, "mid", 560, Math.max(w.w, w.h) * 0.8, 40)
      this.wait = 0
    }
    this.rest(dt)
    this.wait += dt
    if (this.wait > 2.4) {
      this.set("roam")
      this.wait = 0.5
    }
  }
  sleep(dt) {
    const w = this.w,
      g = this.g,
      r = this.el && this.el()
    if (!this.placed) this.go(r || this.free(), 150)
    if (this.step || this.arrived()) {
      this.step = 1
      g.goal = null
      this.wait += dt
      if (this.wait < 1) return this.rest(dt)
      g.curlT = 1
      g.glowT = 0.8
      if (this.wait > 3.2 && Math.floor(this.wait / 1.5) != Math.floor((this.wait - dt) / 1.5))
        this.zz.push({ t: 0, x: g.x + 10 * g.k, y: g.y - 13 * g.k })
    } else this.look(this.goal.x, this.goal.y, dt, 0)
  }
}
// the breath of a sleeping gecko: three dots, growing
World.prototype.after = function (I) {
  const L = this.life
  if (!L) return
  const c = this.c,
    k = this.g.k
  for (const z of L.zz) {
    const a = Math.min(1, z.t * 2) * (1 - z.t / 3.4)
    for (let i = 0; i < 3; i++)
      I.dot(z.x + i * 4.6 * k * 0.9 + Math.sin(z.t * 2 + i) * 2, z.y - z.t * 15 - i * 4.2 * k, (0.8 + i * 0.75) * k * 0.9, c.mid, a)
  }
}

export { World, Life, Gecko, THEME, clamp, lerp }
