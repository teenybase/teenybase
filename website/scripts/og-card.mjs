// Shared by scripts/og-images.mjs (renders the cards) and the builds that point
// og:image at them (docs/.vitepress/config.ts, landing/build.mjs).

import { createHash } from 'node:crypto'
import { HEADLINES, DEFAULT_HEADLINE, LEDE_TEXT } from '../landing/content.mjs'

// Bump when the card design in og-images.mjs changes, so every card counts as stale.
export const CARD_VERSION = 2
export const OG_WIDTH = 1200
export const OG_HEIGHT = 630

export const HOME_CARD = {
  headlineHtml: HEADLINES[DEFAULT_HEADLINE],
  lede: LEDE_TEXT,
  command: 'npx teenybase create my-app --yes',
}

export const cardHash = (inputs) => createHash('sha1').update(JSON.stringify({ v: CARD_VERSION, ...inputs })).digest('hex').slice(0, 12)

// public/ path of a docs page's card ('/' is the docs home)
export const ogFile = (route) => `og/docs${route === '/' ? '/index' : route}.png`
