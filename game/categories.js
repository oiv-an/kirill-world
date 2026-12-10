// Каталог тем игры: список объектов для генерации и для интерфейса.
// Один источник правды: по нему работают и генератор, и клиент, и сервер.
//
// Формат записи: [англ. идентификатор, название по-русски, описание для генерации]
// Идентификатор задаёт имя файла картинки и попадает в запросы к модели.

const ANIMAL_STYLE =
  "A highly realistic professional wildlife photograph for a toddler's visual encyclopedia. " +
  "Show exactly one animal, its whole body fully visible and large in the frame, calm natural pose, " +
  "recognizable silhouette, accurate anatomy, detailed fur feathers or skin, eye-level view, " +
  "bright soft daylight, simple natural habitat with gentle background blur, horizontal composition. " +
  "No other animals, no people, no cages, no aggression, no hunting, no blood, no text, " +
  "no watermark, no border, no logo, no fantasy elements.";

const MACHINE_STYLE =
  "A highly realistic professional photograph for a toddler's visual encyclopedia. " +
  "Show exactly one clean modern machine, its whole body fully visible and large in the frame, " +
  "clear side three-quarter view, accurate mechanical detail, bright soft daylight, " +
  "simple uncluttered background with gentle blur, horizontal composition. " +
  "No people, no other vehicles, no damage, no smoke, no text, no watermark, no border, " +
  "no logo, no brand names, no fantasy elements.";

const VEHICLE_STYLE = MACHINE_STYLE;

const UNDERWATER_STYLE =
  "A highly realistic professional underwater photograph for a toddler's visual encyclopedia. " +
  "Show exactly one sea animal, its whole body fully visible and large in the frame, calm natural pose, " +
  "recognizable silhouette, accurate anatomy, clear blue water, soft sunlight from above, " +
  "gentle background blur, horizontal composition. " +
  "No other animals, no people, no divers, no nets, no aggression, no blood, no text, " +
  "no watermark, no border, no logo, no fantasy elements.";

const FOOD_STYLE =
  "A highly realistic professional food photograph for a toddler's visual encyclopedia. " +
  "Show exactly one whole ripe item, large and fully visible in the frame, natural colors and texture, " +
  "bright soft daylight, plain light background with gentle blur, horizontal composition. " +
  "No people, no hands, no knives, no cut pieces, no plates, no text, no watermark, " +
  "no border, no logo, no packaging, no fantasy elements.";

const INSECT_STYLE =
  "A highly realistic professional macro photograph for a toddler's visual encyclopedia. " +
  "Show exactly one insect or small creature, its whole body fully visible and large in the frame, " +
  "calm natural pose, accurate anatomy, detailed wings and legs, bright soft daylight, " +
  "simple green natural background with gentle blur, horizontal composition. " +
  "No people, no hands, no other creatures, no aggression, no text, no watermark, " +
  "no border, no logo, no fantasy elements, not scary.";

const DINO_STYLE =
  "A highly realistic museum-quality paleoart illustration for a toddler's visual encyclopedia. " +
  "Show exactly one calm friendly dinosaur, its whole body fully visible and large in the frame, " +
  "standing peacefully, accurate scientific anatomy and posture, detailed skin, " +
  "bright daylight, simple prehistoric landscape with gentle background blur, horizontal composition. " +
  "No other dinosaurs, no people, no hunting, no fighting, no open roaring mouth, no teeth display, " +
  "no blood, no volcano eruption, no text, no watermark, no border, no logo. Calm and friendly, not scary.";

const SPACE_STYLE =
  "A highly realistic space photograph for a toddler's visual encyclopedia. " +
  "Show exactly one space object, large and fully visible in the frame, accurate real appearance, " +
  "deep black space background with distant stars, clear lighting, horizontal composition. " +
  "No people, no aliens, no spaceships unless asked, no text, no watermark, no border, " +
  "no logo, no fantasy elements, not scary.";

const CATEGORIES = [
  {
    id: "animals",
    title: "Животные",
    dir: "animals",
    style: ANIMAL_STYLE,
    items: [
      [
        "lion",
        "Лев",
        "an adult male African lion with a full golden mane, standing on a sunny savanna",
      ],
      [
        "tiger",
        "Тигр",
        "an adult Bengal tiger standing in a green forest clearing",
      ],
      [
        "elephant",
        "Слон",
        "an adult African elephant standing on open savanna grass",
      ],
      [
        "giraffe",
        "Жираф",
        "an adult giraffe standing in open African grassland",
      ],
      [
        "zebra",
        "Зебра",
        "an adult plains zebra standing on short savanna grass",
      ],
      [
        "hippo",
        "Бегемот",
        "an adult hippopotamus standing beside a calm river",
      ],
      [
        "rhino",
        "Носорог",
        "an adult white rhinoceros standing on open grassland",
      ],
      [
        "monkey",
        "Обезьяна",
        "a macaque monkey sitting calmly on a low tree branch",
      ],
      [
        "gorilla",
        "Горилла",
        "an adult gorilla standing calmly in a lush forest clearing",
      ],
      [
        "crocodile",
        "Крокодил",
        "an adult crocodile resting calmly on a sandy river bank, side view",
      ],
      [
        "bear",
        "Медведь",
        "an adult brown bear standing calmly in a forest meadow",
      ],
      [
        "wolf",
        "Волк",
        "an adult gray wolf standing calmly in a woodland clearing",
      ],
      ["fox", "Лиса", "an adult red fox standing calmly in a green meadow"],
      [
        "deer",
        "Олень",
        "an adult red deer stag with antlers standing in a forest meadow",
      ],
      [
        "rabbit",
        "Заяц",
        "an adult brown hare sitting calmly in a grassy meadow",
      ],
      [
        "squirrel",
        "Белка",
        "a red squirrel sitting upright on a mossy forest floor",
      ],
      [
        "hedgehog",
        "Ёж",
        "a European hedgehog standing on a clean forest floor among soft grass",
      ],
      [
        "boar",
        "Кабан",
        "an adult wild boar standing calmly in a forest clearing",
      ],
      [
        "moose",
        "Лось",
        "an adult bull moose with broad antlers standing in a northern forest clearing",
      ],
      [
        "beaver",
        "Бобр",
        "an adult beaver standing beside a calm woodland stream, broad tail visible",
      ],
      [
        "dog",
        "Собака",
        "a friendly golden retriever dog standing on green grass",
      ],
      [
        "cat",
        "Кошка",
        "a friendly domestic tabby cat standing on green garden grass",
      ],
      [
        "horse",
        "Лошадь",
        "an adult chestnut horse standing calmly in a sunny pasture",
      ],
      [
        "cow",
        "Корова",
        "a black and white dairy cow standing calmly in a green pasture",
      ],
      [
        "goat",
        "Коза",
        "a white domestic goat standing calmly in a green farm meadow",
      ],
      [
        "sheep",
        "Овца",
        "a fluffy white domestic sheep standing calmly in a green pasture",
      ],
      [
        "pig",
        "Свинья",
        "a clean pink domestic pig standing calmly on straw in a sunny farmyard",
      ],
      [
        "chicken",
        "Курица",
        "an adult brown hen standing calmly on green farm grass",
      ],
      [
        "duck",
        "Утка",
        "an adult mallard duck standing calmly beside a small pond",
      ],
      [
        "rooster",
        "Петух",
        "a colorful adult rooster standing proudly on green farm grass",
      ],
    ],
  },
  {
    id: "machines",
    title: "Стройка",
    dir: "machines",
    style: MACHINE_STYLE,
    items: [
      [
        "excavator",
        "Экскаватор",
        "a yellow crawler excavator with its bucket lowered to the ground at a construction site",
      ],
      [
        "dumptruck",
        "Самосвал",
        "an orange heavy dump truck with a raised sand-filled body at a construction site",
      ],
      [
        "crane",
        "Башенный кран",
        "a tall construction tower crane standing against a clear sky",
      ],
      [
        "mobilecrane",
        "Автокран",
        "a yellow mobile truck crane with its boom extended on a construction site",
      ],
      [
        "bulldozer",
        "Бульдозер",
        "a yellow crawler bulldozer with a wide front blade pushing soil",
      ],
      [
        "loader",
        "Погрузчик",
        "a yellow wheel loader with a full front bucket on a construction site",
      ],
      [
        "grader",
        "Грейдер",
        "a yellow motor grader with a long levelling blade on a dirt road",
      ],
      [
        "roller",
        "Каток",
        "a yellow road roller with a heavy steel drum on fresh asphalt",
      ],
      [
        "mixer",
        "Бетономешалка",
        "a concrete mixer truck with a large rotating drum at a building site",
      ],
      [
        "pump",
        "Бетононасос",
        "a concrete pump truck with a long folded boom at a construction site",
      ],
      [
        "paver",
        "Асфальтоукладчик",
        "an asphalt paver machine laying a smooth black road surface",
      ],
      [
        "minidigger",
        "Мини-экскаватор",
        "a small compact mini excavator digging in a garden plot",
      ],
      [
        "telehandler",
        "Телескопический погрузчик",
        "a telescopic handler with an extended boom and forks at a building site",
      ],
      [
        "forklift",
        "Вилочный погрузчик",
        "a forklift truck lifting a wooden pallet in an open yard",
      ],
      [
        "augerdrill",
        "Ямобур",
        "a truck mounted auger drill boring a hole in the ground",
      ],
      [
        "drillrig",
        "Буровая установка",
        "a tracked drilling rig with a vertical mast on a work site",
      ],
      [
        "pilerig",
        "Сваебойная машина",
        "a pile driving machine with a tall vertical mast at a foundation site",
      ],
      [
        "tractor",
        "Трактор",
        "a green farm tractor with large rear wheels standing on a field track",
      ],
      [
        "crawlertractor",
        "Гусеничный трактор",
        "a crawler tractor with steel tracks standing on bare soil",
      ],
      [
        "liftplatform",
        "Автоподъёмник",
        "a self propelled scissor lift platform raised in an open yard",
      ],
      [
        "cherrypicker",
        "Автовышка",
        "a truck mounted aerial work platform with a raised bucket",
      ],
      [
        "flatbed",
        "Тягач с платформой",
        "a heavy tractor unit pulling a flatbed trailer loaded with construction material",
      ],
      [
        "cementtruck",
        "Цементовоз",
        "a cement tanker truck with a large horizontal silo body",
      ],
      [
        "towtruck",
        "Эвакуатор",
        "a tow truck with an empty tilted flatbed platform",
      ],
      [
        "watertruck",
        "Поливальная машина",
        "a municipal water spraying truck cleaning a street",
      ],
      [
        "sweeper",
        "Уборочная машина",
        "a street sweeper machine with round brushes cleaning a road",
      ],
      [
        "snowplow",
        "Снегоуборочная машина",
        "a snow plow truck with a wide front blade clearing a snowy road",
      ],
      [
        "compressor",
        "Компрессор",
        "a portable towable air compressor unit standing on a work site",
      ],
      [
        "generator",
        "Генератор",
        "a portable diesel power generator unit standing on a work site",
      ],
      [
        "compactor",
        "Виброплита",
        "a plate compactor machine standing on fresh gravel",
      ],
    ],
  },
  {
    id: "transport",
    title: "Транспорт",
    dir: "transport",
    style: VEHICLE_STYLE,
    items: [
      [
        "firetruck",
        "Пожарная машина",
        "a red fire engine with ladders and equipment, parked on a street",
      ],
      [
        "ambulance",
        "Скорая помощь",
        "a white and yellow ambulance van parked on a city street",
      ],
      [
        "police",
        "Полицейская машина",
        "a police patrol car parked on a city street",
      ],
      [
        "garbagetruck",
        "Мусоровоз",
        "a green garbage collection truck parked on a clean street",
      ],
      ["bus", "Автобус", "a modern blue city bus at a bus stop"],
      [
        "trolleybus",
        "Троллейбус",
        "a city trolleybus with overhead poles on a street",
      ],
      ["tram", "Трамвай", "a modern red city tram on rails in a street"],
      ["train", "Поезд", "a modern passenger train at a railway platform"],
      [
        "steamtrain",
        "Паровоз",
        "a classic black steam locomotive standing on rails",
      ],
      [
        "freighttrain",
        "Грузовой поезд",
        "a freight train with colorful cargo wagons on a railway",
      ],
      [
        "metro",
        "Метро",
        "a modern metro train standing at an underground platform",
      ],
      [
        "plane",
        "Самолёт",
        "a large white passenger airplane standing on an airport runway",
      ],
      [
        "smallplane",
        "Маленький самолёт",
        "a small white propeller airplane parked on a grass airfield",
      ],
      [
        "helicopter",
        "Вертолёт",
        "a blue and white helicopter standing on a landing pad",
      ],
      [
        "rocket",
        "Ракета",
        "a white space rocket standing upright on a launch pad",
      ],
      [
        "balloon",
        "Воздушный шар",
        "a colorful hot air balloon floating above a green field",
      ],
      [
        "ship",
        "Корабль",
        "a large cargo ship with containers sailing on calm sea",
      ],
      ["tugboat", "Буксир", "a small red tugboat on calm harbour water"],
      [
        "sailboat",
        "Парусник",
        "a white sailing boat with full sails on calm blue water",
      ],
      ["boat", "Катер", "a small white motorboat on a calm lake"],
      ["ferry", "Паром", "a passenger ferry boat on calm sea water"],
      [
        "submarine",
        "Подводная лодка",
        "a submarine surfacing on calm sea water",
      ],
      ["motorcycle", "Мотоцикл", "a clean sport motorcycle standing on a road"],
      ["bicycle", "Велосипед", "a bicycle standing on a park path"],
      ["scooter", "Самокат", "a kick scooter standing on a park path"],
      [
        "racecar",
        "Гоночная машина",
        "a red racing car standing on a race track",
      ],
      ["pickup", "Пикап", "a blue pickup truck parked on a country road"],
      ["van", "Фургон", "a white delivery van parked on a city street"],
      ["taxi", "Такси", "a yellow taxi car parked on a city street"],
      [
        "harvester",
        "Комбайн",
        "a green combine harvester standing in a wheat field",
      ],
    ],
  },
];

// Дополнительные темы вынесены в отдельные файлы, чтобы этот не разрастался.
const { EXTRA } = require("./categories-extra.js");
const { PLACES } = require("./categories-places.js");
const food = EXTRA.find((c) => c.id === "food");
const fruits = new Set([
  "apple",
  "banana",
  "orange",
  "pear",
  "grapes",
  "strawberry",
  "watermelon",
  "melon",
  "pineapple",
  "lemon",
  "peach",
  "plum",
  "cherry",
  "kiwi",
  "mango",
  "avocado",
]);
const otherFood = new Set(["mushroom", "bread", "egg"]);
const foodGroups = [
  {
    id: "fruits",
    title: "Фрукты",
    items: food.items.filter((i) => fruits.has(i[0])),
  },
  {
    id: "vegetables",
    title: "Овощи",
    items: food.items.filter((i) => !fruits.has(i[0]) && !otherFood.has(i[0])),
  },
  {
    id: "food",
    title: "Другие продукты",
    items: food.items.filter((i) => otherFood.has(i[0])),
  },
].map((group) => ({ ...food, ...group, itemPrefix: "food" }));
CATEGORIES.push(
  ...EXTRA.flatMap((c) => (c.id === "food" ? foodGroups : [c])),
  ...PLACES,
);

CATEGORIES.push(...require("./categories-everyday.js").EVERYDAY);

// Плоский список всех объектов: используется генератором и проверками.
const ALL = CATEGORIES.flatMap((c) =>
  c.items.map(([id, title, subject]) => ({
    category: c.id,
    dir: c.dir,
    id,
    title,
    file: id + ".png",
    prompt: subject + ". " + c.style,
  })),
);

module.exports = { CATEGORIES, ALL };
