/**
 * The 72 Micro-seasons (七十二候) of the traditional Japanese calendar, each about five days long.
 * Start dates are the conventional fixed Gregorian dates; the true dates drift by a day with the
 * solar terms, which is precise enough for a menu theme.
 */
export type MonthDay = { month: number; day: number }

export type MicroSeason = {
  name: string
  /** The reading in Hepburn romanisation, for the English site. */
  reading: string
  /** The reading in hiragana, for the Japanese site. */
  kana: string
  english: string
  start: MonthDay
  end: MonthDay
  /** Its place among the 72 kō, counted as the old calendar does: 1 is the first of spring (東風解凍). */
  ordinal: number
  /** The first day of the Micro-season that follows. */
  next: MonthDay
  /** The solar term (二十四節気) it belongs to; each holds three Micro-seasons. */
  solarTerm: { name: string; english: string }
}

/** How many Micro-seasons the year holds. */
export const microSeasonCount = 72

type Entry = [name: string, reading: string, kana: string, english: string, month: number, day: number]

// Ordered by start date within the calendar year.
const entries: Entry[] = [
  ['芹乃栄', 'seri sunawachi sakau', 'せりすなわちさかう', 'Parsley flourishes', 1, 5],
  ['水泉動', 'shimizu atataka o fukumu', 'しみずあたたかをふくむ', 'Springs thaw', 1, 10],
  ['雉始雊', 'kiji hajimete naku', 'きじはじめてなく', 'Pheasants start to call', 1, 15],
  ['款冬華', 'fuki no hana saku', 'ふきのはなさく', 'Butterburs bud', 1, 20],
  ['水沢腹堅', 'sawamizu kōri tsumeru', 'さわみずこおりつめる', 'Ice thickens on streams', 1, 25],
  ['鶏始乳', 'niwatori hajimete toya ni tsuku', 'にわとりはじめてとやにつく', 'Hens start laying eggs', 1, 30],
  ['東風解凍', 'harukaze kōri o toku', 'はるかぜこおりをとく', 'East wind melts the ice', 2, 4],
  ['黄鶯睍睆', 'kōō kenkan su', 'こうおうけんかんす', 'Bush warblers start singing', 2, 9],
  ['魚上氷', 'uo kōri o izuru', 'うおこおりをいずる', 'Fish emerge from the ice', 2, 14],
  ['土脉潤起', 'tsuchi no shō uruoi okoru', 'つちのしょううるおいおこる', 'Rain moistens the soil', 2, 19],
  ['霞始靆', 'kasumi hajimete tanabiku', 'かすみはじめてたなびく', 'Mist starts to linger', 2, 24],
  ['草木萌動', 'sōmoku mebae izuru', 'そうもくめばえいずる', 'Grass sprouts, trees bud', 3, 1],
  ['蟄虫啓戸', 'sugomori mushi to o hiraku', 'すごもりむしとをひらく', 'Hibernating insects surface', 3, 6],
  ['桃始笑', 'momo hajimete saku', 'ももはじめてさく', 'First peach blossoms', 3, 11],
  ['菜虫化蝶', 'namushi chō to naru', 'なむしちょうとなる', 'Caterpillars become butterflies', 3, 16],
  ['雀始巣', 'suzume hajimete sukuu', 'すずめはじめてすくう', 'Sparrows start to nest', 3, 21],
  ['櫻始開', 'sakura hajimete saku', 'さくらはじめてさく', 'First cherry blossoms', 3, 26],
  ['雷乃発声', 'kaminari sunawachi koe o hassu', 'かみなりすなわちこえをはっす', 'Distant thunder', 3, 31],
  ['玄鳥至', 'tsubame kitaru', 'つばめきたる', 'Swallows return', 4, 5],
  ['鴻雁北', 'kōgan kaeru', 'こうがんかえる', 'Wild geese fly north', 4, 10],
  ['虹始見', 'niji hajimete arawaru', 'にじはじめてあらわる', 'First rainbows', 4, 15],
  ['葭始生', 'ashi hajimete shōzu', 'あしはじめてしょうず', 'First reeds sprout', 4, 20],
  ['霜止出苗', 'shimo yamite nae izuru', 'しもやみてなえいずる', 'Last frost, rice seedlings grow', 4, 25],
  ['牡丹華', 'botan hana saku', 'ぼたんはなさく', 'Peonies bloom', 4, 30],
  ['蛙始鳴', 'kawazu hajimete naku', 'かわずはじめてなく', 'Frogs start singing', 5, 5],
  ['蚯蚓出', 'mimizu izuru', 'みみずいずる', 'Worms surface', 5, 10],
  ['竹笋生', 'takenoko shōzu', 'たけのこしょうず', 'Bamboo shoots sprout', 5, 15],
  ['蚕起食桑', 'kaiko okite kuwa o hamu', 'かいこおきてくわをはむ', 'Silkworms start feasting on mulberry leaves', 5, 21],
  ['紅花栄', 'benibana sakau', 'べにばなさかう', 'Safflowers bloom', 5, 26],
  ['麦秋至', 'mugi no toki itaru', 'むぎのときいたる', 'Wheat ripens', 5, 31],
  ['蟷螂生', 'kamakiri shōzu', 'かまきりしょうず', 'Praying mantises hatch', 6, 6],
  ['腐草為螢', 'kusaretaru kusa hotaru to naru', 'くされたるくさほたるとなる', 'Fireflies rise from the grass', 6, 11],
  ['梅子黄', 'ume no mi kibamu', 'うめのみきばむ', 'Plums turn yellow', 6, 16],
  ['乃東枯', 'natsukarekusa karuru', 'なつかれくさかるる', 'Self-heal withers', 6, 21],
  ['菖蒲華', 'ayame hana saku', 'あやめはなさく', 'Irises bloom', 6, 26],
  ['半夏生', 'hange shōzu', 'はんげしょうず', 'Crow-dipper sprouts', 7, 2],
  ['温風至', 'atsukaze itaru', 'あつかぜいたる', 'Warm winds blow', 7, 7],
  ['蓮始開', 'hasu hajimete hiraku', 'はすはじめてひらく', 'First lotus blossoms', 7, 12],
  ['鷹乃学習', 'taka sunawachi waza o narau', 'たかすなわちわざをならう', 'Hawks learn to fly', 7, 17],
  ['桐始結花', 'kiri hajimete hana o musubu', 'きりはじめてはなをむすぶ', 'Paulownia trees set seed', 7, 23],
  ['土潤溽暑', 'tsuchi uruōte mushi atsushi', 'つちうるおうてむしあつし', 'Earth is damp, air is humid', 7, 28],
  ['大雨時行', 'taiu tokidoki furu', 'たいうときどきふる', 'Great rains sometimes fall', 8, 2],
  ['涼風至', 'suzukaze itaru', 'すずかぜいたる', 'Cool winds blow', 8, 7],
  ['寒蝉鳴', 'higurashi naku', 'ひぐらしなく', 'Evening cicadas sing', 8, 12],
  ['蒙霧升降', 'fukaki kiri matō', 'ふかききりまとう', 'Thick fog descends', 8, 17],
  ['綿柎開', 'wata no hana shibe hiraku', 'わたのはなしべひらく', 'Cotton flowers bloom', 8, 23],
  ['天地始粛', 'tenchi hajimete samushi', 'てんちはじめてさむし', 'Heat starts to die down', 8, 28],
  ['禾乃登', 'kokumono sunawachi minoru', 'こくものすなわちみのる', 'Rice ripens', 9, 2],
  ['草露白', 'kusa no tsuyu shiroshi', 'くさのつゆしろし', 'Dew glistens white on grass', 9, 7],
  ['鶺鴒鳴', 'sekirei naku', 'せきれいなく', 'Wagtails sing', 9, 12],
  ['玄鳥去', 'tsubame saru', 'つばめさる', 'Swallows leave', 9, 17],
  ['雷乃収声', 'kaminari sunawachi koe o osamu', 'かみなりすなわちこえをおさむ', 'Thunder ceases', 9, 23],
  ['蟄虫坏戸', 'mushi kakurete to o fusagu', 'むしかくれてとをふさぐ', 'Insects hole up underground', 9, 28],
  ['水始涸', 'mizu hajimete karuru', 'みずはじめてかるる', 'Farmers drain the fields', 10, 3],
  ['鴻雁来', 'kōgan kitaru', 'こうがんきたる', 'Wild geese return', 10, 8],
  ['菊花開', 'kiku no hana hiraku', 'きくのはなひらく', 'Chrysanthemums bloom', 10, 13],
  ['蟋蟀在戸', 'kirigirisu to ni ari', 'きりぎりすとにあり', 'Crickets chirp at the door', 10, 18],
  ['霜始降', 'shimo hajimete furu', 'しもはじめてふる', 'First frost', 10, 23],
  ['霎時施', 'kosame tokidoki furu', 'こさめときどきふる', 'Light rains sometimes fall', 10, 28],
  ['楓蔦黄', 'momiji tsuta kibamu', 'もみじつたきばむ', 'Maple leaves and ivy turn yellow', 11, 2],
  ['山茶始開', 'tsubaki hajimete hiraku', 'つばきはじめてひらく', 'Camellias bloom', 11, 7],
  ['地始凍', 'chi hajimete kōru', 'ちはじめてこおる', 'The land starts to freeze', 11, 12],
  ['金盞香', 'kinsenka saku', 'きんせんかさく', 'Daffodils bloom', 11, 17],
  ['虹蔵不見', 'niji kakurete miezu', 'にじかくれてみえず', 'Rainbows hide', 11, 22],
  ['朔風払葉', 'kitakaze konoha o harau', 'きたかぜこのはをはらう', 'North wind strips the leaves', 11, 27],
  ['橘始黄', 'tachibana hajimete kibamu', 'たちばなはじめてきばむ', 'Tachibana citrus turns yellow', 12, 2],
  ['閉塞成冬', 'sora samuku fuyu to naru', 'そらさむくふゆとなる', 'Cold sets in, winter begins', 12, 7],
  ['熊蟄穴', 'kuma ana ni komoru', 'くまあなにこもる', 'Bears start hibernating', 12, 12],
  ['鱖魚群', 'sake no uo muragaru', 'さけのうおむらがる', 'Salmon gather upstream', 12, 16],
  ['乃東生', 'natsukarekusa shōzu', 'なつかれくさしょうず', 'Self-heal sprouts', 12, 21],
  ['麋角解', 'sawashika no tsuno otsuru', 'さわしかのつのおつる', 'Deer shed their antlers', 12, 26],
  ['雪下出麦', 'yuki watarite mugi nobiru', 'ゆきわたりてむぎのびる', 'Wheat sprouts under snow', 12, 31],
]

const key = (month: number, day: number) => month * 100 + day

/** The 24 solar terms, from the start of spring; each spans three Micro-seasons. */
const solarTerms: [name: string, english: string][] = [
  ['立春', 'Start of spring'],
  ['雨水', 'Rainwater'],
  ['啓蟄', 'Insects awaken'],
  ['春分', 'Spring equinox'],
  ['清明', 'Clear and bright'],
  ['穀雨', 'Grain rain'],
  ['立夏', 'Start of summer'],
  ['小満', 'Lesser ripening'],
  ['芒種', 'Grain in ear'],
  ['夏至', 'Summer solstice'],
  ['小暑', 'Lesser heat'],
  ['大暑', 'Greater heat'],
  ['立秋', 'Start of autumn'],
  ['処暑', 'Heat withdraws'],
  ['白露', 'White dew'],
  ['秋分', 'Autumn equinox'],
  ['寒露', 'Cold dew'],
  ['霜降', 'Frost falls'],
  ['立冬', 'Start of winter'],
  ['小雪', 'Lesser snow'],
  ['大雪', 'Greater snow'],
  ['冬至', 'Winter solstice'],
  ['小寒', 'Lesser cold'],
  ['大寒', 'Greater cold'],
]

const firstOfSpring = entries.findIndex(([name]) => name === '東風解凍')

function dayBefore({ month, day }: MonthDay): MonthDay {
  const date = new Date(2001, month - 1, day - 1) // 2001: any non-leap year works for fixed dates
  return { month: date.getMonth() + 1, day: date.getDate() }
}

/** The Micro-season the given local date falls in. */
export function microSeasonOn(date: Date): MicroSeason {
  const today = key(date.getMonth() + 1, date.getDate())
  // Before 5 January the date still belongs to the last season of the previous year.
  let index = entries.findLastIndex(([, , , , m, d]) => key(m, d) <= today)
  if (index === -1) index = entries.length - 1

  const [name, reading, kana, english, month, day] = entries[index]
  const [, , , , nextMonth, nextDay] = entries[(index + 1) % entries.length]
  const next = { month: nextMonth, day: nextDay }
  // The list runs by calendar year; the old calendar counts from the start of spring.
  const ordinal = ((index - firstOfSpring + entries.length) % entries.length) + 1
  const [termName, termEnglish] = solarTerms[Math.floor((ordinal - 1) / 3)]
  return { name, reading, kana, english, start: { month, day }, end: dayBefore(next), ordinal, next, solarTerm: { name: termName, english: termEnglish } }
}
