/**
 * The 72 Micro-seasons (七十二候) of the traditional Japanese calendar, each about five days long.
 * Start dates are the conventional fixed Gregorian dates; the true dates drift by a day with the
 * solar terms, which is precise enough for a menu theme.
 */
export type MonthDay = { month: number; day: number }

export type MicroSeason = {
  name: string
  reading: string
  english: string
  start: MonthDay
  end: MonthDay
}

type Entry = [name: string, reading: string, english: string, month: number, day: number]

// Ordered by start date within the calendar year.
const entries: Entry[] = [
  ['芹乃栄', 'seri sunawachi sakau', 'Parsley flourishes', 1, 5],
  ['水泉動', 'shimizu atataka o fukumu', 'Springs thaw', 1, 10],
  ['雉始雊', 'kiji hajimete naku', 'Pheasants start to call', 1, 15],
  ['款冬華', 'fuki no hana saku', 'Butterburs bud', 1, 20],
  ['水沢腹堅', 'sawamizu kōri tsumeru', 'Ice thickens on streams', 1, 25],
  ['鶏始乳', 'niwatori hajimete toya ni tsuku', 'Hens start laying eggs', 1, 30],
  ['東風解凍', 'harukaze kōri o toku', 'East wind melts the ice', 2, 4],
  ['黄鶯睍睆', 'kōō kenkan su', 'Bush warblers start singing', 2, 9],
  ['魚上氷', 'uo kōri o izuru', 'Fish emerge from the ice', 2, 14],
  ['土脉潤起', 'tsuchi no shō uruoi okoru', 'Rain moistens the soil', 2, 19],
  ['霞始靆', 'kasumi hajimete tanabiku', 'Mist starts to linger', 2, 24],
  ['草木萌動', 'sōmoku mebae izuru', 'Grass sprouts, trees bud', 3, 1],
  ['蟄虫啓戸', 'sugomori mushi to o hiraku', 'Hibernating insects surface', 3, 6],
  ['桃始笑', 'momo hajimete saku', 'First peach blossoms', 3, 11],
  ['菜虫化蝶', 'namushi chō to naru', 'Caterpillars become butterflies', 3, 16],
  ['雀始巣', 'suzume hajimete sukuu', 'Sparrows start to nest', 3, 21],
  ['櫻始開', 'sakura hajimete saku', 'First cherry blossoms', 3, 26],
  ['雷乃発声', 'kaminari sunawachi koe o hassu', 'Distant thunder', 3, 31],
  ['玄鳥至', 'tsubame kitaru', 'Swallows return', 4, 5],
  ['鴻雁北', 'kōgan kaeru', 'Wild geese fly north', 4, 10],
  ['虹始見', 'niji hajimete arawaru', 'First rainbows', 4, 15],
  ['葭始生', 'ashi hajimete shōzu', 'First reeds sprout', 4, 20],
  ['霜止出苗', 'shimo yamite nae izuru', 'Last frost, rice seedlings grow', 4, 25],
  ['牡丹華', 'botan hana saku', 'Peonies bloom', 4, 30],
  ['蛙始鳴', 'kawazu hajimete naku', 'Frogs start singing', 5, 5],
  ['蚯蚓出', 'mimizu izuru', 'Worms surface', 5, 10],
  ['竹笋生', 'takenoko shōzu', 'Bamboo shoots sprout', 5, 15],
  ['蚕起食桑', 'kaiko okite kuwa o hamu', 'Silkworms start feasting on mulberry leaves', 5, 21],
  ['紅花栄', 'benibana sakau', 'Safflowers bloom', 5, 26],
  ['麦秋至', 'mugi no toki itaru', 'Wheat ripens', 5, 31],
  ['蟷螂生', 'kamakiri shōzu', 'Praying mantises hatch', 6, 6],
  ['腐草為螢', 'kusaretaru kusa hotaru to naru', 'Fireflies rise from the grass', 6, 11],
  ['梅子黄', 'ume no mi kibamu', 'Plums turn yellow', 6, 16],
  ['乃東枯', 'natsukarekusa karuru', 'Self-heal withers', 6, 21],
  ['菖蒲華', 'ayame hana saku', 'Irises bloom', 6, 26],
  ['半夏生', 'hange shōzu', 'Crow-dipper sprouts', 7, 2],
  ['温風至', 'atsukaze itaru', 'Warm winds blow', 7, 7],
  ['蓮始開', 'hasu hajimete hiraku', 'First lotus blossoms', 7, 12],
  ['鷹乃学習', 'taka sunawachi waza o narau', 'Hawks learn to fly', 7, 17],
  ['桐始結花', 'kiri hajimete hana o musubu', 'Paulownia trees set seed', 7, 23],
  ['土潤溽暑', 'tsuchi uruōte mushi atsushi', 'Earth is damp, air is humid', 7, 28],
  ['大雨時行', 'taiu tokidoki furu', 'Great rains sometimes fall', 8, 2],
  ['涼風至', 'suzukaze itaru', 'Cool winds blow', 8, 7],
  ['寒蝉鳴', 'higurashi naku', 'Evening cicadas sing', 8, 12],
  ['蒙霧升降', 'fukaki kiri matō', 'Thick fog descends', 8, 17],
  ['綿柎開', 'wata no hana shibe hiraku', 'Cotton flowers bloom', 8, 23],
  ['天地始粛', 'tenchi hajimete samushi', 'Heat starts to die down', 8, 28],
  ['禾乃登', 'kokumono sunawachi minoru', 'Rice ripens', 9, 2],
  ['草露白', 'kusa no tsuyu shiroshi', 'Dew glistens white on grass', 9, 7],
  ['鶺鴒鳴', 'sekirei naku', 'Wagtails sing', 9, 12],
  ['玄鳥去', 'tsubame saru', 'Swallows leave', 9, 17],
  ['雷乃収声', 'kaminari sunawachi koe o osamu', 'Thunder ceases', 9, 23],
  ['蟄虫坏戸', 'mushi kakurete to o fusagu', 'Insects hole up underground', 9, 28],
  ['水始涸', 'mizu hajimete karuru', 'Farmers drain the fields', 10, 3],
  ['鴻雁来', 'kōgan kitaru', 'Wild geese return', 10, 8],
  ['菊花開', 'kiku no hana hiraku', 'Chrysanthemums bloom', 10, 13],
  ['蟋蟀在戸', 'kirigirisu to ni ari', 'Crickets chirp at the door', 10, 18],
  ['霜始降', 'shimo hajimete furu', 'First frost', 10, 23],
  ['霎時施', 'kosame tokidoki furu', 'Light rains sometimes fall', 10, 28],
  ['楓蔦黄', 'momiji tsuta kibamu', 'Maple leaves and ivy turn yellow', 11, 2],
  ['山茶始開', 'tsubaki hajimete hiraku', 'Camellias bloom', 11, 7],
  ['地始凍', 'chi hajimete kōru', 'The land starts to freeze', 11, 12],
  ['金盞香', 'kinsenka saku', 'Daffodils bloom', 11, 17],
  ['虹蔵不見', 'niji kakurete miezu', 'Rainbows hide', 11, 22],
  ['朔風払葉', 'kitakaze konoha o harau', 'North wind strips the leaves', 11, 27],
  ['橘始黄', 'tachibana hajimete kibamu', 'Tachibana citrus turns yellow', 12, 2],
  ['閉塞成冬', 'sora samuku fuyu to naru', 'Cold sets in, winter begins', 12, 7],
  ['熊蟄穴', 'kuma ana ni komoru', 'Bears start hibernating', 12, 12],
  ['鱖魚群', 'sake no uo muragaru', 'Salmon gather upstream', 12, 16],
  ['乃東生', 'natsukarekusa shōzu', 'Self-heal sprouts', 12, 21],
  ['麋角解', 'sawashika no tsuno otsuru', 'Deer shed their antlers', 12, 26],
  ['雪下出麦', 'yuki watarite mugi nobiru', 'Wheat sprouts under snow', 12, 31],
]

const key = (month: number, day: number) => month * 100 + day

function dayBefore({ month, day }: MonthDay): MonthDay {
  const date = new Date(2001, month - 1, day - 1) // 2001: any non-leap year works for fixed dates
  return { month: date.getMonth() + 1, day: date.getDate() }
}

/** The Micro-season the given local date falls in. */
export function microSeasonOn(date: Date): MicroSeason {
  const today = key(date.getMonth() + 1, date.getDate())
  // Before 5 January the date still belongs to the last season of the previous year.
  let index = entries.findLastIndex(([, , , m, d]) => key(m, d) <= today)
  if (index === -1) index = entries.length - 1

  const [name, reading, english, month, day] = entries[index]
  const [, , , nextMonth, nextDay] = entries[(index + 1) % entries.length]
  return { name, reading, english, start: { month, day }, end: dayBefore({ month: nextMonth, day: nextDay }) }
}
