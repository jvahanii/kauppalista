import type { Register } from 'claude-code'

// A small deterministic generator, so the shelves look the same on every draw.
let seed = 7
const rand = (): number => {
  seed = (seed * 1664525 + 1013904223) % 4294967296

  return seed / 4294967296
}

const PRODUCTS = ['#d9534f', '#f0ad4e', '#f7d154', '#5cb85c', '#4a9fd8', '#8e6bbf', '#e8e2d0', '#e07b9b', '#3f9c8f', '#c9743a']

// Four shelves of packets, tins and bottles across the back wall.
const shelves = (): string => {
  const parts: string[] = []
  const boards = [250, 350, 450, 550]

  for (const board of boards) {
    let x = 20

    while (x < 1580) {
      const w = 26 + Math.floor(rand() * 22)
      const hgt = 38 + Math.floor(rand() * 40)
      const color = PRODUCTS[Math.floor(rand() * PRODUCTS.length)]
      const round = rand() < 0.4 ? 10 : 3

      parts.push(`<rect x="${x}" y="${board - hgt}" width="${w}" height="${hgt}" rx="${round}" fill="${color}"/>`)
      parts.push(`<rect x="${x + 4}" y="${board - hgt + 10}" width="${w - 8}" height="${Math.floor(hgt / 4)}" fill="#ffffff" opacity="0.55"/>`)
      x += w + 3
    }
    parts.push(`<rect x="0" y="${board}" width="1600" height="12" fill="#b9b2a2"/>`)
    parts.push(`<rect x="0" y="${board + 12}" width="1600" height="5" fill="#00000022"/>`)
  }

  return parts.join('')
}

const sign = (x: number, label: string, color: string): string =>
  `<g><path d="M${x - 70} 20V90M${x + 70} 20V90" stroke="#8a8a8a" stroke-width="3"/>` +
  `<rect x="${x - 100}" y="86" width="200" height="58" rx="8" fill="${color}"/>` +
  `<text x="${x}" y="125" font-family="sans-serif" font-size="30" font-weight="700" fill="#ffffff" text-anchor="middle">${label}</text></g>`

const SCENE =
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1600 900" preserveAspectRatio="xMidYMid slice">` +
  `<style>` +
  `.cart{animation:drift 48s ease-in-out infinite alternate}` +
  `.glow{animation:hum 9s ease-in-out infinite alternate}` +
  `.night{opacity:0}` +
  `@media (prefers-color-scheme: dark){.night{opacity:0.62}}` +
  `@keyframes drift{from{transform:translateX(0)}to{transform:translateX(-140px)}}` +
  `@keyframes hum{from{opacity:0.85}to{opacity:1}}` +
  `</style>` +
  `<defs>` +
  `<linearGradient id="wall" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#f6f1e4"/><stop offset="1" stop-color="#e6dfcc"/></linearGradient>` +
  `<linearGradient id="floor" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#d8d4c8"/><stop offset="1" stop-color="#b9b5a8"/></linearGradient>` +
  `</defs>` +
  `<rect width="1600" height="900" fill="url(#wall)"/>` +
  `<rect width="1600" height="60" fill="#dcd6c6"/>` +
  `<g class="glow">` +
  `<rect x="120" y="16" width="260" height="22" rx="11" fill="#fffef2"/>` +
  `<rect x="480" y="16" width="260" height="22" rx="11" fill="#fffef2"/>` +
  `<rect x="860" y="16" width="260" height="22" rx="11" fill="#fffef2"/>` +
  `<rect x="1240" y="16" width="260" height="22" rx="11" fill="#fffef2"/>` +
  `</g>` +
  sign(260, 'Hedelmät', '#4f9d4f') +
  sign(800, 'Maito', '#3d86c6') +
  sign(1340, 'Leipä', '#c27a35') +
  `<rect x="0" y="170" width="1600" height="440" fill="#cfc8b6" opacity="0.5"/>` +
  shelves() +
  `<rect x="0" y="600" width="1600" height="300" fill="url(#floor)"/>` +
  `<path d="M0 640H1600M0 710H1600M0 800H1600M200 600L-200 900M600 600L400 900M1000 600L1000 900M1400 600L1600 900" stroke="#ffffff" stroke-width="3" opacity="0.35" fill="none"/>` +
  `<g class="cart">` +
  `<path d="M1150 720H1400L1370 800H1180Z" fill="#e5e5e5" stroke="#7d7d7d" stroke-width="5" stroke-linejoin="round"/>` +
  `<path d="M1170 745H1385M1175 770H1378M1230 720L1240 800M1290 720V800M1350 720L1340 800" stroke="#9a9a9a" stroke-width="3" fill="none"/>` +
  `<path d="M1150 720L1118 680H1085" stroke="#7d7d7d" stroke-width="7" stroke-linecap="round" fill="none"/>` +
  `<path d="M1190 800L1180 835M1360 800L1370 835" stroke="#7d7d7d" stroke-width="5"/>` +
  `<circle cx="1180" cy="845" r="13" fill="#444"/><circle cx="1370" cy="845" r="13" fill="#444"/>` +
  `<rect x="1210" y="676" width="34" height="46" rx="6" fill="#d9534f"/>` +
  `<rect x="1252" y="690" width="30" height="32" rx="6" fill="#f7d154"/>` +
  `<rect x="1294" y="668" width="26" height="54" rx="10" fill="#5cb85c"/>` +
  `</g>` +
  `<rect class="night" width="1600" height="900" fill="#101820"/>` +
  `</svg>`

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    try {
      const set = await $.theme.set({ backdrop: { scene: 'supermarket', glass: { blur: 14, opacity: 0.6 } } })

      if (!set.isDrawn) {
        $.ui.status(set.reason)
      }
    } catch (error) {
      $.ui.log(String(error))
    }

    return next(e)
  })

  on('ui.render', { component: 'Backdrop' }, ($, e, next) => {
    if (e.surface !== 'desktop' && e.surface !== 'mobile') {
      return next(e)
    }
    const { Svg } = $.ui.resolve(e)

    return <Svg source={SCENE} alt="A supermarket aisle with shelves of groceries and a shopping cart" isInteractive={false} />
  })
}
