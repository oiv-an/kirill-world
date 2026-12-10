// Темы про рукотворный мир и природные явления.
// Формат записи: [англ. идентификатор, название по-русски, описание для генерации]
//
// Все темы здесь неживые, поэтому погружение вглубь для них разрешено:
// у здания можно посмотреть устройство, у снега — из чего он состоит.

const { BUILDING_STYLE, SEASON_STYLE, WEATHER_STYLE } = require("./styles.js");

const PLACES = [
  {
    id: "buildings",
    title: "Здания",
    dir: "buildings",
    style: BUILDING_STYLE,
    items: [
      [
        "firestation",
        "Пожарная часть",
        "a fire station building with wide red garage doors open",
      ],
      [
        "hospital",
        "Больница",
        "a modern hospital building with a big entrance canopy",
      ],
      ["school", "Школа", "a friendly school building with many windows"],
      [
        "kindergarten",
        "Детский сад",
        "a small colorful kindergarten building with a playground beside it",
      ],
      ["cafe", "Кафе", "a cozy small cafe with awning and outdoor tables"],
      [
        "restaurant",
        "Ресторан",
        "an elegant restaurant building with large warm windows in the evening",
      ],
      [
        "shop",
        "Магазин",
        "a small neighbourhood grocery shop with wide windows",
      ],
      [
        "supermarket",
        "Супермаркет",
        "a large modern supermarket building with a wide glass front",
      ],
      [
        "bakery",
        "Пекарня",
        "a small bakery with a warm window full of bread loaves",
      ],
      [
        "pharmacy",
        "Аптека",
        "a small clean pharmacy building with a green cross emblem",
      ],
      [
        "policestation",
        "Полиция",
        "a calm police station building with blue and white colours",
      ],
      ["postoffice", "Почта", "a small post office building with mail boxes"],
      ["bank", "Банк", "a solid bank building with columns at the entrance"],
      [
        "library",
        "Библиотека",
        "a quiet library building with tall arched windows",
      ],
      ["museum", "Музей", "a grand museum building with wide stone steps"],
      ["theatre", "Театр", "a beautiful theatre building with columns"],
      ["cinema", "Кинотеатр", "a modern cinema building with a bright facade"],
      [
        "trainstation",
        "Вокзал",
        "a railway station building with a big clock on the facade",
      ],
      [
        "airport",
        "Аэропорт",
        "an airport terminal building with a glass front and control tower",
      ],
      [
        "busstation",
        "Автовокзал",
        "a bus station building with a long covered platform",
      ],
      [
        "gasstation",
        "Заправка",
        "a clean petrol station with a wide canopy over the pumps",
      ],
      ["church", "Храм", "a white church with golden domes"],
      ["lighthouse", "Маяк", "a tall striped lighthouse on a rocky shore"],
      ["windmill", "Мельница", "an old wooden windmill in a green field"],
      ["barn", "Амбар", "a red wooden barn in a farm field"],
      ["greenhouse", "Теплица", "a long glass greenhouse full of green plants"],
      ["house", "Дом", "a cosy family house with a small garden"],
      [
        "apartment",
        "Многоэтажка",
        "a tall modern apartment building with many balconies",
      ],
      ["castle", "Замок", "an old stone castle with towers on a green hill"],
      ["bridge", "Мост", "a large road bridge crossing a calm wide river"],
    ],
  },
  {
    id: "seasons",
    title: "Времена года",
    dir: "seasons",
    style: SEASON_STYLE,
    items: [
      [
        "spring",
        "Весна",
        "a spring meadow with fresh green grass and blooming trees",
      ],
      [
        "summer",
        "Лето",
        "a bright summer meadow with tall green grass and full trees",
      ],
      [
        "autumn",
        "Осень",
        "an autumn park with golden and red leaves on the trees",
      ],
      ["winter", "Зима", "a quiet winter forest covered with deep white snow"],
      [
        "snowdrop",
        "Подснежник",
        "small white snowdrop flowers growing through melting snow",
      ],
      ["blossom", "Цветение", "an apple tree fully covered with white blossom"],
      [
        "freshleaves",
        "Молодые листья",
        "bright young green leaves on a tree branch in spring",
      ],
      [
        "thaw",
        "Оттепель",
        "melting snow and small streams of water in early spring",
      ],
      ["puddle", "Лужа", "a clear puddle on a path reflecting the spring sky"],
      [
        "greenfield",
        "Зелёное поле",
        "a wide green field under a blue summer sky",
      ],
      ["haystack", "Стог сена", "a round haystack in a mown summer field"],
      [
        "sunflowerfield",
        "Поле подсолнухов",
        "a field of tall sunflowers turned to the sun",
      ],
      [
        "wheatfield",
        "Пшеничное поле",
        "a golden wheat field ready for harvest",
      ],
      [
        "fallenleaves",
        "Опавшие листья",
        "a carpet of yellow and red fallen leaves on the ground",
      ],
      [
        "harvest",
        "Урожай",
        "baskets of apples and pumpkins in an autumn garden",
      ],
      ["fog", "Туман", "morning fog lying over an autumn field"],
      [
        "barebranches",
        "Голые ветки",
        "bare tree branches against a grey late autumn sky",
      ],
      [
        "firstsnow",
        "Первый снег",
        "first thin snow covering grass and fallen leaves",
      ],
      ["snowdrift", "Сугроб", "a deep smooth snowdrift beside a winter path"],
      ["frost", "Иней", "delicate white frost covering grass and twigs"],
      ["icicles", "Сосульки", "clear icicles hanging from a snowy roof edge"],
      [
        "frozenlake",
        "Замёрзшее озеро",
        "a frozen lake with smooth ice and snowy banks",
      ],
      [
        "snowytree",
        "Заснеженное дерево",
        "a lone tree covered in heavy fresh snow",
      ],
      [
        "sunnywinter",
        "Солнечная зима",
        "bright winter sunshine over a snowy field",
      ],
      [
        "springriver",
        "Весенняя река",
        "a wide river full of water in spring flood",
      ],
      [
        "summernight",
        "Летний вечер",
        "a warm summer evening over a quiet field at sunset",
      ],
      [
        "autumnrainday",
        "Осенний дождь",
        "grey autumn rain over a park with wet leaves",
      ],
      [
        "newyeartree",
        "Ёлка в снегу",
        "a snow covered fir tree in a quiet winter forest",
      ],
      [
        "springgarden",
        "Весенний сад",
        "a garden with blooming fruit trees in spring",
      ],
      ["autumnforest", "Осенний лес", "a mixed forest in full autumn colours"],
    ],
  },
  {
    id: "weather",
    title: "Погода",
    dir: "weather",
    style: WEATHER_STYLE,
    items: [
      [
        "sunny",
        "Солнечно",
        "a clear blue sky with bright sun over a green field",
      ],
      ["cloudy", "Облачно", "soft white clouds covering most of the sky"],
      [
        "overcast",
        "Пасмурно",
        "a completely grey overcast sky over a calm landscape",
      ],
      ["rain", "Дождь", "steady rain falling over a green meadow"],
      [
        "heavyrain",
        "Ливень",
        "heavy summer rain with big drops and wet ground",
      ],
      ["drizzle", "Морось", "fine drizzle over a quiet grey landscape"],
      ["rainbow", "Радуга", "a bright rainbow over a green field after rain"],
      [
        "thunderstorm",
        "Гроза",
        "distant lightning in dark storm clouds far above a field",
      ],
      [
        "snowfall",
        "Снегопад",
        "large soft snowflakes falling over a quiet field",
      ],
      ["blizzard", "Метель", "wind blowing snow across an open snowy field"],
      ["hail", "Град", "white hailstones lying on green grass after a storm"],
      [
        "fogweather",
        "Туман",
        "thick fog hiding the distance over a calm field",
      ],
      ["mist", "Дымка", "light mist over a morning meadow"],
      ["dew", "Роса", "morning dew drops on green grass"],
      ["wind", "Ветер", "wind bending tall grass in a wide open field"],
      ["breeze", "Лёгкий ветер", "gentle breeze moving leaves on a sunny day"],
      ["heat", "Жара", "shimmering hot air over a dry summer road"],
      [
        "frostweather",
        "Мороз",
        "a crisp frosty morning with white ground and clear sky",
      ],
      ["sunrise", "Восход", "the sun rising over a calm horizon"],
      ["sunset", "Закат", "a colourful sunset sky over a quiet field"],
      [
        "clearnight",
        "Звёздная ночь",
        "a clear night sky full of stars above a dark field",
      ],
      [
        "moonlight",
        "Лунная ночь",
        "bright full moon lighting a calm night landscape",
      ],
      ["stormclouds", "Тучи", "dark heavy storm clouds gathering over a field"],
      [
        "cumulus",
        "Кучевые облака",
        "big fluffy white cumulus clouds in a blue sky",
      ],
      [
        "cirrus",
        "Перистые облака",
        "thin high cirrus clouds in a pale blue sky",
      ],
      [
        "sunshower",
        "Дождь при солнце",
        "light rain falling while the sun is shining",
      ],
      [
        "puddles",
        "Лужи после дождя",
        "puddles on a path reflecting the sky after rain",
      ],
      ["wetroad", "Мокрая дорога", "a wet road reflecting light after rain"],
      [
        "snowcover",
        "Снежный покров",
        "fresh untouched snow covering an open field",
      ],
      ["icyground", "Гололёд", "a thin layer of clear ice covering a path"],
    ],
  },
];

module.exports = { PLACES };
