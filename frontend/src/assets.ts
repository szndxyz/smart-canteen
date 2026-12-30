const MAP: Record<string, string> = {
  "/figma/avatar.png": "/img/avatar.4f81ea1b.webp",
  "/figma/avocado.png": "/img/avocado.e10fa37d.webp",
  "/figma/bacons.png": "/img/bacons.93127645.webp",
  "/figma/burger.png": "/img/burger.5e9388bf.webp",
  "/figma/cheese.png": "/img/cheese.29e81631.webp",
  "/figma/coleslaw.png": "/img/coleslaw.cc144708.webp",
  "/figma/fries.png": "/img/fries.a13a51f8.webp",
  "/figma/mozzarella.png": "/img/mozzarella.9e257c01.webp",
  "/figma/mushroom.png": "/img/mushroom.bb6d98cf.webp",
  "/figma/onion-rings.png": "/img/onion-rings.062182fd.webp",
  "/figma/onions.png": "/img/onions.d6b54791.webp",
  "/figma/pickles.png": "/img/pickles.c45d31ba.webp",
  "/figma/salad.png": "/img/salad.9920cf2d.webp",
  "/figma/tomato.png": "/img/tomato.f3eb0426.webp",
};

export function imgUrl(src: string): string {
  if (!src) return src;
  return MAP[src] ?? src;
}
