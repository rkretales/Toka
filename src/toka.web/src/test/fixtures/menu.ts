import type { PublicMenu } from '../../guest/menu/menuApi'

const eur = (amount: number) => ({ amount, currency: 'EUR' })

export const dineInMenu: PublicMenu = {
  sections: [
    {
      id: 's1',
      name: { en: 'Sashimi', ja: 'お造り' },
      kind: 'food',
      dishes: [
        { id: 'd1', name: { en: 'Sea bream, kelp-cured', ja: '鯛の昆布締め' }, description: { en: 'Cured overnight in kombu.', ja: '一晩昆布で締めた鯛。' }, grossPrice: eur(24), allergens: ['fish', 'soybeans'], soldOut: false },
        { id: 'd2', name: { en: 'Hokkaido scallop', ja: '北海道産帆立' }, description: { en: '', ja: '' }, grossPrice: eur(22), allergens: ['molluscs', 'soybeans'], soldOut: true },
      ],
    },
    {
      id: 's2',
      name: { en: 'Sweets', ja: '甘味' },
      kind: 'food',
      dishes: [{ id: 'd3', name: { en: 'Yuzu sorbet', ja: '柚子シャーベット' }, description: { en: '', ja: '' }, grossPrice: eur(8), allergens: [], soldOut: false }],
    },
  ],
  setMenus: [
    {
      id: 'm1',
      name: { en: 'Short kaiseki', ja: '小懐石' },
      description: { en: 'Five courses.', ja: '五品。' },
      kind: 'kaiseki',
      grossPricePerGuest: eur(95),
      allergens: ['fish', 'soybeans'],
      courses: [
        { position: 1, courseName: { en: 'Sashimi', ja: '向付' }, dish: { en: 'Sea bream, kelp-cured', ja: '鯛の昆布締め' } },
        { position: 2, courseName: { en: 'Sweet', ja: '水菓子' }, dish: { en: 'Yuzu sorbet', ja: '柚子シャーベット' } },
      ],
    },
  ],
}
