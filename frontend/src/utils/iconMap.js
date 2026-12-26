/**
 * Catalog Icon Mapping Layer
 *
 * Converts descriptor icon values stored in the database (e.g. 'gold-icon')
 * to displayable emoji characters on the frontend.
 *
 * The database stores descriptive, UI-agnostic string identifiers.
 * This mapping layer is the single place to update if the icon library changes.
 *
 * Resolution order for an unknown descriptor:
 *   1. Exact match in ICON_MAP
 *   2. Keyword inference via KEYWORD_MAP (substring match)
 *   3. Default fallback → 🏷️
 */

// ---------------------------------------------------------------------------
// 1. Exact-match mapping — covers all seeded and known descriptor strings
// ---------------------------------------------------------------------------
const ICON_MAP = {
  // ── Brands ──────────────────────────────────────────────────────────────
  'gold-icon':     '👑',
  'diamond-icon':  '💎',
  'silver-icon':   '✨',
  'pearl-icon':    '🌸',
  'platinum-icon': '🔱',
  'ruby-icon':     '🔴',
  'emerald-icon':  '💚',
  'sapphire-icon': '🔵',
  'copper-icon':   '🟤',
  'bronze-icon':   '🏵️',

  // ── Types ────────────────────────────────────────────────────────────────
  'luxury-gold':     '💍',
  'premium-diamond': '💎',
  'everyday-silver': '🌟',
  'classic-pearl':   '📿',
  'bridal':          '👰',
  'ethnic':          '🪔',
  'contemporary':    '🌐',
  'handmade':        '🤝',
  'antique':         '🏺',

  // ── Categories ───────────────────────────────────────────────────────────
  'rings-icon':     '💍',
  'necklaces-icon': '📿',
  'earrings-icon':  '✨',
  'bracelets-icon': '💫',
  'chains-icon':    '🔗',
  'chains':         '🔗',      // bare title used as titleHint
  'pendant-icon':   '🔮',
  'bangle-icon':    '💛',
  'anklet-icon':    '🌼',
  'brooch-icon':    '🌺',
  'bangles-icon':   '💛',
  'anklets-icon':   '🌼',
  'brooches-icon':  '🌺',
  'pendants-icon':  '🔮',
  'nosepins-icon':  '🌿',
  'hairpins-icon':  '🌷',
  'watches-icon':   '⌚',
  'charms-icon':    '🎀',

  // ── Subcategories ─────────────────────────────────────────────────────────
  'bridal-rings':        '👰',
  'statement-necklaces': '📿',
  'stud-earrings':       '💫',
  'charm-bracelets':     '🌸',
  'hoop-earrings':       '🔵',
  'drop-earrings':       '💧',
  'tennis-necklace':     '📿',
  'choker':              '💜',
  'solitaire':           '💍',
  'eternity-ring':       '♾️',
  'cocktail-ring':       '🍸',
  'signet-ring':         '📛',
  'tennis-bracelet':     '🔗',
  'bangle-set':          '💛',
  'charm-anklet':        '🌼',
  'nose-stud':           '🌿',
};

// ---------------------------------------------------------------------------
// 2. Keyword inference — product types FIRST, then materials
//    The loop returns on first match, so ordering determines priority.
//    "Gold Chain" should match "chain" (product type) not "gold" (material).
// ---------------------------------------------------------------------------
const KEYWORD_MAP = [
  // ── Product types (highest priority) ─────────────────────────────────────
  // Specific styles first, then broad categories
  ['bridal',    '👰'],
  ['wedding',   '👰'],
  ['solitaire', '💍'],
  ['eternity',  '♾️'],
  ['cocktail',  '🍸'],
  ['signet',    '📛'],
  ['choker',    '💜'],
  ['pendant',   '🔮'],
  ['locket',    '🔮'],
  ['chain',     '🔗'],
  ['necklace',  '📿'],
  ['haar',      '📿'],     // South Asian term for necklace
  ['mala',      '📿'],
  ['jhumka',    '✨'],     // South Asian earring style
  ['chandbali', '✨'],
  ['stud',      '💫'],
  ['hoop',      '🔵'],
  ['drop',      '💧'],
  ['earring',   '✨'],
  ['ring',      '💍'],
  ['bangle',    '💛'],
  ['churi',     '💛'],     // South Asian term for bangle
  ['bracelet',  '💫'],
  ['anklet',    '🌼'],
  ['brooch',    '🌺'],
  ['charm',     '🎀'],
  ['nosering',  '🌿'],
  ['nosepin',   '🌿'],
  ['hairpin',   '🌷'],
  ['watch',     '⌚'],
  ['set',       '✨'],

  // ── Materials / finishes (lower priority) ────────────────────────────────
  // Only matched when no product type keyword was found above
  ['diamond',   '💎'],
  ['ruby',      '🔴'],
  ['emerald',   '💚'],
  ['sapphire',  '🔵'],
  ['pearl',     '🌸'],
  ['gold',      '👑'],
  ['silver',    '✨'],
  ['platinum',  '🔱'],
  ['copper',    '🟤'],
  ['bronze',    '🏵️'],
];

// ---------------------------------------------------------------------------
// 3. Public API
// ---------------------------------------------------------------------------

/**
 * Resolve a database icon descriptor to an emoji.
 *
 * Resolution order:
 *   1. Exact key lookup in ICON_MAP against iconValue (fastest, most precise)
 *   2. Keyword substring inference against iconValue via KEYWORD_MAP
 *   3. If iconValue is empty or unmatched, repeat steps 1–2 using titleHint
 *   4. Default fallback → 🏷️
 *
 * @param {string} iconValue  - The raw icon string stored in MongoDB (may be empty).
 * @param {string} [titleHint] - Optional: the item's title, used as a fallback
 *                               search string when iconValue yields no match.
 *                               Allows legacy records with icon:'' to still resolve.
 * @returns {string} An emoji glyph.
 */
export function resolveIcon(iconValue, titleHint) {
  const tryResolve = (str) => {
    if (!str) return null;
    const normalized = str.trim().toLowerCase();
    // Exact match
    if (ICON_MAP[normalized]) return ICON_MAP[normalized];
    // Keyword inference
    for (const [keyword, emoji] of KEYWORD_MAP) {
      if (normalized.includes(keyword)) return emoji;
    }
    return null;
  };

  return tryResolve(iconValue) || tryResolve(titleHint) || '🏷️';
}
