export interface EmojiItem {
  cat: string
  e: string
}

export const EMOJI_CATS: { cat: string; items: string[] }[] = [
  {
    cat: 'Smileys',
    items: ['😀', '😂', '🙂', '😉', '😍', '😎', '🤔', '😴', '😭', '😡', '🥳', '😱', '🤯', '😴', '🤗', '🙃', '😇', '🤠', '🤡', '👻']
  },
  {
    cat: 'Gestes',
    items: ['👍', '👎', '👏', '🙏', '💪', '🤝', '✋', '👋', '🙌', '🫶', '👌', '✌️', '🤞', '👀', '🧠', '❤️', '💔', '💯', '✨', '🔥', '⭐']
  },
  {
    cat: 'Objets & divers',
    items: ['🎉', '💡', '✅', '❌', '⚠️', '❓', '❗', '💬', '📌', '🔒', '🎯', '📝', '📖', '✏️', '🚀', '🌙', '☀️', '🌧️', '🍀', '🎁', '🎵', '🏆', '💰', '⏰', '🔔', '🧭', '🗺️']
  },
  {
    cat: 'Animaux & nature',
    items: ['🐸', '🐱', '🐶', '🦊', '🐝', '🐢', '🦁', '🐘', '🦄', '🌸', '🌲', '🌵', '🌈', '⛄', '🌊', '🍀', '🍁', '🌻', '🍄', '🐌']
  },
  {
    cat: 'Food & voyages',
    items: ['🍕', '🍔', '🍩', '🍎', '🥐', '☕', '🍷', '🚗', '✈️', '🚀', '🏠', '🏔️', '🏖️', '🧳', '⛺', '🎒', '⌚', '📱', '💻', '🖊️']
  }
]

export const allEmojis = (): EmojiItem[] => EMOJI_CATS.flatMap((c) => c.items.map((e) => ({ cat: c.cat, e })))

export const filterEmojis = (q: string): EmojiItem[] => {
  const query = q.trim().toLowerCase()
  const all = allEmojis()
  if (!query) return all
  return all.filter((x) => x.cat.toLowerCase().includes(query) || x.e === q.trim())
}
