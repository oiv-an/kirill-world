// Общие требования к картинкам по типам тем.
// Держим отдельно, чтобы списки объектов оставались короткими.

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
  "Show exactly one sea creature, its whole body fully visible and large in the frame, calm natural pose, " +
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
  "Show exactly one small creature, its whole body fully visible and large in the frame, " +
  "calm natural pose, accurate anatomy, detailed wings and legs, bright soft daylight, " +
  "simple green natural background with gentle blur, horizontal composition. " +
  "No people, no hands, no other creatures, no aggression, no text, no watermark, " +
  "no border, no logo, no fantasy elements, friendly and not scary.";

const DINO_STYLE =
  "A highly realistic museum-quality paleoart illustration for a toddler's visual encyclopedia. " +
  "Show exactly one calm friendly dinosaur, its whole body fully visible and large in the frame, " +
  "standing peacefully, accurate scientific anatomy and posture, detailed skin, " +
  "bright daylight, simple prehistoric landscape with gentle background blur, horizontal composition. " +
  "No other dinosaurs, no people, no hunting, no fighting, no roaring, no bared teeth, " +
  "no blood, no erupting volcano, no text, no watermark, no border, no logo. Calm and friendly, not scary.";

const SPACE_STYLE =
  "A highly realistic space photograph for a toddler's visual encyclopedia. " +
  "Show exactly one space object, large and fully visible in the frame, accurate real appearance, " +
  "deep black space background with distant stars, clear lighting, horizontal composition. " +
  "No people, no aliens, no text, no watermark, no border, no logo, " +
  "no fantasy elements, calm and not scary.";

const BUILDING_STYLE =
  "A highly realistic professional architectural photograph for a toddler's visual encyclopedia. " +
  "Show exactly one building, its whole facade fully visible and large in the frame, " +
  "clear front three-quarter view, recognizable purpose at first glance, tidy and welcoming, " +
  "bright soft daylight, simple uncluttered surroundings with gentle background blur, horizontal composition. " +
  "No people, no crowds, no cars in front, no ruins, no construction mess, no text, no signs with letters, " +
  "no watermark, no border, no logo, no brand names, no fantasy elements.";

const SEASON_STYLE =
  "A highly realistic professional landscape photograph for a toddler's visual encyclopedia. " +
  "Show one calm outdoor scene where the season is obvious at first glance from colours and nature, " +
  "wide open view, a few trees and simple ground, bright natural light, horizontal composition. " +
  "No people, no animals, no buildings in focus, no vehicles, no text, no watermark, " +
  "no border, no logo, no fantasy elements. Peaceful and pleasant.";

const WEATHER_STYLE =
  "A highly realistic professional photograph for a toddler's visual encyclopedia. " +
  "Show one calm outdoor scene where the weather is obvious at first glance from the sky and the ground, " +
  "wide open view with plenty of sky, simple landscape below, horizontal composition. " +
  "No people, no animals, no vehicles, no damage, no destruction, no lightning strikes hitting objects, " +
  "no text, no watermark, no border, no logo, no fantasy elements. Calm and not frightening.";

module.exports = {
  ANIMAL_STYLE,
  MACHINE_STYLE,
  VEHICLE_STYLE,
  UNDERWATER_STYLE,
  FOOD_STYLE,
  INSECT_STYLE,
  DINO_STYLE,
  SPACE_STYLE,
  BUILDING_STYLE,
  SEASON_STYLE,
  WEATHER_STYLE,
};
