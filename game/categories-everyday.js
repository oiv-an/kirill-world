// Первые десятки дополнительных тем, согласованных пользователем.
const OBJECT_STYLE =
  "A photorealistic educational image for a toddler. Show one complete recognizable object, large in frame, accurate proportions and functional details, soft natural light, uncluttered pale background, horizontal composition. No people, hands, text, labels, logos, brands, damage or fantasy. Tools are switched off and safely resting. No exposed sharp blade close-ups.";
const PORT_STYLE =
  "A photorealistic educational image for a toddler. One main ship or port structure, fully visible in a calm uncluttered coastal setting, realistic proportions, soft daylight, horizontal composition. No people, accidents, rough seas, smoke, text, logos or fantasy.";
const EVERYDAY = [
  {
    id: "tools",
    title: "Инструменты",
    items: [
      ["hammer", "Молоток", "a claw hammer with a wooden handle"],
      ["screwdriver", "Отвёртка", "a manual screwdriver with a red handle"],
      ["wrench", "Гаечный ключ", "an open ended steel wrench"],
      [
        "pliers",
        "Плоскогубцы",
        "closed combination pliers with insulated handles",
      ],
      [
        "drill",
        "Дрель",
        "a cordless electric drill standing safely on its battery",
      ],
      ["saw", "Пила", "a hand saw resting flat, viewed from a safe distance"],
      [
        "plane",
        "Рубанок",
        "a woodworking hand plane with blade safely enclosed",
      ],
      [
        "tape",
        "Рулетка",
        "a measuring tape housing with a short blank yellow strip, no numbers",
      ],
      ["level", "Уровень", "a yellow spirit level with green bubble vials"],
      ["brush", "Кисть", "a clean wide paint brush with a wooden handle"],
    ],
  },
  {
    id: "music",
    title: "Музыкальные инструменты",
    items: [
      ["guitar", "Гитара", "an acoustic six string guitar"],
      ["piano", "Пианино", "an upright acoustic piano with uncovered keys"],
      ["drum", "Барабан", "a single snare drum"],
      ["violin", "Скрипка", "a wooden violin"],
      ["trumpet", "Труба", "a brass trumpet"],
      ["flute", "Флейта", "a silver transverse concert flute"],
      ["accordion", "Аккордеон", "an accordion with bellows slightly extended"],
      ["xylophone", "Ксилофон", "a wooden xylophone with ordered wooden bars"],
      ["tambourine", "Бубен", "a round tambourine with metal jingles"],
      ["harp", "Арфа", "a full concert harp with visible strings"],
    ],
  },
  {
    id: "home",
    title: "Техника дома",
    items: [
      ["fridge", "Холодильник", "a closed domestic refrigerator"],
      ["washer", "Стиральная машина", "a front loading washing machine"],
      ["stove", "Плита", "a kitchen electric stove with oven, switched off"],
      ["kettle", "Чайник", "a closed electric kettle, switched off"],
      ["vacuum", "Пылесос", "a canister vacuum cleaner with attached hose"],
      ["microwave", "Микроволновка", "a closed microwave oven"],
      ["toaster", "Тостер", "a two slot toaster, unplugged"],
      ["fan", "Вентилятор", "a table fan with a protective grille"],
      ["iron", "Утюг", "an unplugged iron standing upright on its heel"],
      ["lamp", "Лампа", "a simple table lamp with shade"],
    ],
  },
  {
    id: "clothes",
    title: "Одежда и обувь",
    items: [
      ["jacket", "Куртка", "a child's jacket laid flat"],
      ["boots", "Сапоги", "a matching pair of child rain boots"],
      ["hat", "Шапка", "a knitted winter hat"],
      ["tshirt", "Футболка", "a plain cotton T shirt laid flat"],
      ["trousers", "Брюки", "a pair of child trousers laid flat"],
      ["dress", "Платье", "a simple child dress laid flat"],
      ["socks", "Носки", "a matching pair of cotton socks"],
      ["mittens", "Варежки", "a matching pair of knitted mittens"],
      ["scarf", "Шарф", "a knitted scarf neatly arranged"],
      ["sneakers", "Кроссовки", "a matching pair of child sneakers"],
    ],
  },
  {
    id: "sports",
    title: "Спорт",
    items: [
      ["ball", "Мяч", "a classic black and white soccer ball"],
      ["basketball", "Баскетбольный мяч", "an orange basketball"],
      ["racket", "Ракетка", "a tennis racket"],
      ["skis", "Лыжи", "a matching pair of skis with bindings"],
      ["skates", "Коньки", "a matching pair of ice skates"],
      ["helmet", "Шлем", "a bicycle safety helmet"],
      ["rope", "Скакалка", "a jump rope neatly arranged with two handles"],
      ["hoop", "Обруч", "a colorful hula hoop"],
      ["sled", "Санки", "a wooden sled with metal runners"],
      ["shuttlecock", "Волан", "a white badminton shuttlecock"],
    ],
  },
  {
    id: "port",
    title: "Корабли и порт",
    style: PORT_STYLE,
    items: [
      [
        "container",
        "Контейнеровоз",
        "a container ship with neatly stacked containers on calm water",
      ],
      ["tanker", "Танкер", "an oil tanker on calm sea water"],
      [
        "icebreaker",
        "Ледокол",
        "an icebreaker moving gently through thin sea ice",
      ],
      [
        "sailboat",
        "Парусная яхта",
        "a sailing yacht with white sails on calm water",
      ],
      ["lifeboat", "Спасательный катер", "an orange rescue boat on calm water"],
      ["portcrane", "Портовый кран", "a large quayside container gantry crane"],
      ["dock", "Причал", "a clear empty dock beside calm harbor water"],
      ["buoy", "Буй", "a red navigation buoy floating on calm blue water"],
      ["anchor", "Якорь", "a large ship anchor resting safely on a quay"],
      [
        "drydock",
        "Сухой док",
        "an empty dry dock with stepped walls and closed gate",
      ],
    ],
  },
].map((c) => ({ ...c, dir: c.id, style: c.style || OBJECT_STYLE }));
module.exports = { EVERYDAY };
