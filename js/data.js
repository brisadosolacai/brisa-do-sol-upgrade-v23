/**
 * Brisa do Sol Açaí — Catálogo Oficial Atualizado (Brisa Supremo, Linha Premium & Milk-Shake 400 ml)
 * Slogan: Seu açaí, do seu jeito!
 */
window.BRISA_DATA = (function () {
  const STORE = {
    name: "Brisa do Sol Açaí",
    slogan: "Seu açaí, do seu jeito!",
    whatsapp: "5584994527534",
    whatsappDisplay: "(84) 99452-7534",
    pixKey: "(84) 99452-7534",
    pixKeyClean: "84994527534",
    instagramHandle: "@brisadosolacai",
    instagramUrl: "https://instagram.com/brisadosolacai",
    serviceModeNote: "Exclusivo para Retirada ou Delivery",
    extraPrice: 2.0
  };

  // 1. ESCOLHA SEU CREME (Até 2 opções)
  const CREAMS = [
    "Açaí",
    "Cupuaçu",
    "Ninho",
    "Ninho Trufado",
    "Tapioca",
    "Abacaxi Suíço",
    "Floresta Negra",
    "Chiclete com Banana",
    "Morango ou Babaloo",
    "Menta com Chocolate"
  ];

  // 2. ESCOLHA SEU RECHEIO OU CALDA (1 opção)
  const FILLINGS_AND_SYRUPS = [
    "Recheio de Avelã",
    "Recheio de Pistache",
    "Recheio de Leitinho",
    "Mousse de Abacaxi",
    "Mousse de Maracujá",
    "Calda de Morango",
    "Calda de Chocolate",
    "Leite Condensado"
  ];

  // 3. ESCOLHA SEUS ACOMPANHAMENTOS (Até 3 opções)
  const TOPPINGS = [
    "Ovomaltine",
    "Gotas de Chocolate",
    "Canudinho",
    "Bis",
    "Leite em pó",
    "Farinha Láctea",
    "M&M",
    "Jujuba",
    "Sucrilhos",
    "Granola",
    "Paçoca",
    "Chocoball",
    "Amendoim",
    "Aveia em Flocos",
    "Coco Ralado"
  ];

  // 4. ESCOLHA SUA FRUTA (1 opção)
  const FRUITS = ["Banana", "Uva", "Abacaxi Cremoso"];

  // Sabores de Milk-Shake (Copo 400 ml com tampa bolha + Chantilly)
  const MILKSHAKE_FLAVORS = ["Morango", "Chocolate", "Maltine"];

  // Mantém aliases retrocompatíveis caso algum script legado consulte
  const TOPPINGS_TRAD = TOPPINGS;
  const TOPPINGS_GOURMET = [];
  const FILLINGS = FILLINGS_AND_SYRUPS.slice(0, 5);
  const SYRUPS = FILLINGS_AND_SYRUPS.slice(5);

  const BUILDER_SIZES = {
    supremo: [
      {
        id: "supremo-200",
        line: "supremo",
        lineLabel: "Brisa Supremo",
        size: "200 ml",
        sizeKey: "200",
        price: 10.0,
        summary: "2 Cremes • 3 Acompanhamentos • 1 Cobertura/Recheio • 1 Fruta",
        limits: { cremes: 2, cobertura: 1, acomp: 3, frutas: 1 },
        image: "assets/images/isopor-trad-200.jpg",
        tileBg: "#F7F2F7"
      },
      {
        id: "supremo-300",
        line: "supremo",
        lineLabel: "Brisa Supremo",
        size: "300 ml",
        sizeKey: "300",
        price: 16.0,
        summary: "2 Cremes • 3 Acompanhamentos • 1 Cobertura/Recheio • 1 Fruta",
        limits: { cremes: 2, cobertura: 1, acomp: 3, frutas: 1 },
        image: "assets/images/acai-gourmet.jpg",
        tileBg: "#FFFAF4"
      },
      {
        id: "supremo-500",
        line: "supremo",
        lineLabel: "Brisa Supremo",
        size: "500 ml",
        sizeKey: "500",
        price: 21.0,
        summary: "2 Cremes • 3 Acompanhamentos • 1 Cobertura/Recheio • 1 Fruta",
        limits: { cremes: 2, cobertura: 1, acomp: 3, frutas: 1 },
        image: "assets/images/isopor-trad-500.jpg",
        tileBg: "#F7F2F7"
      }
    ],
    garrafa: [
      {
        id: "garrafa-400",
        line: "garrafa",
        lineLabel: "Açaí na Garrafa",
        size: "400 ml",
        sizeKey: "400",
        price: 13.0,
        summary: "Até 2 cremes à escolha + leite em pó + leite condensado",
        limits: { cremes: 2, cobertura: 0, acomp: 0, frutas: 0 },
        image: "assets/images/acai-garrafa.jpg",
        tileBg: "#F7F2F7"
      },
      {
        id: "garrafa-500",
        line: "garrafa",
        lineLabel: "Açaí na Garrafa",
        size: "500 ml",
        sizeKey: "500",
        price: 16.0,
        summary: "Até 2 cremes à escolha + leite em pó + leite condensado",
        limits: { cremes: 2, cobertura: 0, acomp: 0, frutas: 0 },
        image: "assets/images/acai-garrafa.jpg",
        tileBg: "#F7F2F7"
      }
    ],
    milkshake: [
      {
        id: "milkshake-400",
        line: "milkshake",
        lineLabel: "Milk-Shake",
        size: "400 ml",
        sizeKey: "400",
        price: 17.0,
        summary: "Copo 400 ml (tampa bolha) • Todos os cremes + sabores clássicos • Acompanha Chantilly!",
        limits: { flavor: 1 },
        image: "assets/images/milkshake.jpg",
        tileBg: "#FFEEEE"
      }
    ]
  };

  // LINHA PREMIUM — Copo Trufado 400 ml (R$ 22,00): Trufado (recheio) + 2 Cremes + 1 Fruta + 1 Acompanhamento
  const PREMIUM_CUPS = [
    {
      id: "premium-ferrero",
      slug: "ferrero-rocher",
      name: "Ferrero Rocher",
      trufadoLabel: "Trufado de Avelã e Amendoim",
      subtitle: "Linha Premium • Copo Trufado 400 ml",
      category: "premium",
      categoryLabel: "Linha Premium",
      size: "400 ml",
      price: 22.0,
      rating: "5.0",
      badge: "Mais Pedido",
      shortDesc: "Trufado com recheio de avelã + 2 cremes + 1 fruta + 1 acompanhamento inclusos.",
      fullDesc: "Copo Trufado 400 ml generosamente trufado com recheio de avelã! Inclui até 2 cremes à sua escolha, 1 fruta fresca e 1 acompanhamento.",
      image: "assets/images/premium-ferrero.jpg",
      tileBg: "#FFFAF4"
    },
    {
      id: "premium-maracuja",
      slug: "supremo-maracuja",
      name: "Supremo Maracujá",
      trufadoLabel: "Trufado de Mousse de Maracujá",
      subtitle: "Linha Premium • Copo Trufado 400 ml",
      category: "premium",
      categoryLabel: "Linha Premium",
      size: "400 ml",
      price: 22.0,
      rating: "4.9",
      badge: "Tropical",
      shortDesc: "Trufado com mousse de maracujá + 2 cremes + 1 fruta + 1 acompanhamento inclusos.",
      fullDesc: "Copo Trufado 400 ml generosamente trufado com mousse de maracujá! Inclui até 2 cremes à sua escolha, 1 fruta fresca e 1 acompanhamento.",
      image: "assets/images/premium-maracuja.jpg",
      tileBg: "#FFF8EC"
    },
    {
      id: "premium-leitinho",
      slug: "leitinho-gold",
      name: "Leitinho Gold",
      trufadoLabel: "Trufado de Recheio de Leitinho",
      subtitle: "Linha Premium • Copo Trufado 400 ml",
      category: "premium",
      categoryLabel: "Linha Premium",
      size: "400 ml",
      price: 22.0,
      rating: "5.0",
      badge: "Sucesso",
      shortDesc: "Trufado com recheio de leitinho + 2 cremes + 1 fruta + 1 acompanhamento inclusos.",
      fullDesc: "Copo Trufado 400 ml generosamente trufado com creme de leitinho! Inclui até 2 cremes à sua escolha, 1 fruta fresca e 1 acompanhamento.",
      image: "assets/images/premium-leitinho.jpg",
      tileBg: "#F7F2F7"
    },
    {
      id: "premium-abacaxi",
      slug: "delicia-de-abacaxi",
      name: "Delícia de Abacaxi",
      trufadoLabel: "Trufado de Mousse de Abacaxi",
      subtitle: "Linha Premium • Copo Trufado 400 ml",
      category: "premium",
      categoryLabel: "Linha Premium",
      size: "400 ml",
      price: 22.0,
      rating: "4.9",
      badge: "Refrescante",
      shortDesc: "Trufado com mousse de abacaxi + 2 cremes + 1 fruta + 1 acompanhamento inclusos.",
      fullDesc: "Copo Trufado 400 ml generosamente trufado com mousse de abacaxi! Inclui até 2 cremes à sua escolha, 1 fruta fresca e 1 acompanhamento.",
      image: "assets/images/premium-abacaxi.jpg",
      tileBg: "#FFF4EC"
    },
    {
      id: "premium-pistache",
      slug: "tentacao-de-pistache",
      name: "Tentação de Pistache",
      trufadoLabel: "Trufado de Recheio de Pistache",
      subtitle: "Linha Premium • Copo Trufado 400 ml",
      category: "premium",
      categoryLabel: "Linha Premium",
      size: "400 ml",
      price: 22.0,
      rating: "5.0",
      badge: "Exclusivo",
      shortDesc: "Trufado com recheio de pistache + 2 cremes + 1 fruta + 1 acompanhamento inclusos.",
      fullDesc: "Copo Trufado 400 ml generosamente trufado com creme de pistache nobre! Inclui até 2 cremes à sua escolha, 1 fruta fresca e 1 acompanhamento.",
      image: "assets/images/premium-pistache.jpg",
      tileBg: "#F6F9E1"
    }
  ];

  const CATALOG = [
    {
      id: "supremo-200",
      name: "Brisa Supremo 200 ml",
      subtitle: "Uma única linha, infinitas possibilidades!",
      category: "supremo",
      categoryLabel: "Brisa Supremo",
      size: "200 ml",
      price: 10.0,
      rating: "5.0",
      badge: "Isopor 200ml",
      shortDesc: "2 cremes + 3 acompanhamentos + 1 recheio ou calda + 1 fruta inclusos.",
      image: "assets/images/isopor-trad-200.jpg",
      tileBg: "#F7F2F7",
      actionType: "builder",
      route: "#montar/supremo/200"
    },
    {
      id: "supremo-300",
      name: "Brisa Supremo 300 ml",
      subtitle: "Uma única linha, infinitas possibilidades!",
      category: "supremo",
      categoryLabel: "Brisa Supremo",
      size: "300 ml",
      price: 16.0,
      rating: "5.0",
      badge: "Mais Pedido",
      shortDesc: "2 cremes + 3 acompanhamentos + 1 recheio ou calda + 1 fruta inclusos.",
      image: "assets/images/acai-gourmet.jpg",
      tileBg: "#FFFAF4",
      actionType: "builder",
      route: "#montar/supremo/300"
    },
    {
      id: "supremo-500",
      name: "Brisa Supremo 500 ml",
      subtitle: "Uma única linha, infinitas possibilidades!",
      category: "supremo",
      categoryLabel: "Brisa Supremo",
      size: "500 ml",
      price: 21.0,
      rating: "5.0",
      badge: "Isopor 500ml",
      shortDesc: "2 cremes + 3 acompanhamentos + 1 recheio ou calda + 1 fruta inclusos.",
      image: "assets/images/isopor-trad-500.jpg",
      tileBg: "#F7F2F7",
      actionType: "builder",
      route: "#montar/supremo/500"
    },
    ...PREMIUM_CUPS.map((item) => ({
      ...item,
      actionType: "premium",
      route: `#premium/${item.slug}`
    })),
    {
      id: "garrafa-400",
      name: "Açaí na Garrafa 400 ml",
      subtitle: "Prático para levar • Até 2 cremes à escolha",
      category: "garrafa",
      categoryLabel: "Açaí na Garrafa",
      size: "400 ml",
      price: 13.0,
      rating: "5.0",
      badge: "Garrafa 400ml",
      shortDesc: "Garrafa 400 ml com até 2 sabores de creme à escolha + leite em pó + leite condensado.",
      image: "assets/images/acai-garrafa.jpg",
      tileBg: "#F7F2F7",
      actionType: "builder",
      route: "#montar/garrafa/400"
    },
    {
      id: "garrafa-500",
      name: "Açaí na Garrafa 500 ml",
      subtitle: "Mais cremosidade na garrafa • Até 2 cremes à escolha",
      category: "garrafa",
      categoryLabel: "Açaí na Garrafa",
      size: "500 ml",
      price: 16.0,
      rating: "5.0",
      badge: "Garrafa 500ml",
      shortDesc: "Garrafa 500 ml com até 2 sabores de creme à escolha + leite em pó + leite condensado.",
      image: "assets/images/acai-garrafa.jpg",
      tileBg: "#F7F2F7",
      actionType: "builder",
      route: "#montar/garrafa/500"
    },
    {
      id: "milkshake-400",
      name: "Milk-Shake 400 ml",
      subtitle: "Copo 400 ml com tampa bolha • Com Chantilly!",
      category: "milkshake",
      categoryLabel: "Milk-Shake",
      size: "400 ml",
      price: 17.0,
      rating: "5.0",
      badge: "Tampa Bolha",
      shortDesc: "Escolha entre todos os 10 cremes disponíveis ou Morango, Chocolate e Maltine. Acompanha Chantilly!",
      image: "assets/images/milkshake.jpg",
      tileBg: "#FFEEEE",
      actionType: "milkshake",
      route: "#montar/milkshake/400"
    }
  ];

  const CATEGORIES = [
    {
      id: "supremo",
      shortName: "Brisa Supremo",
      tagline: "200 ml, 300 ml e 500 ml • A partir de R$ 10,00",
      image: "assets/images/acai-gourmet.jpg",
      route: "#montar/supremo/300"
    },
    {
      id: "premium",
      shortName: "Copo Trufado",
      tagline: "Linha Premium 400 ml • R$ 22,00",
      image: "assets/images/premium-ferrero.jpg",
      route: "#premium"
    },
    {
      id: "garrafa",
      shortName: "Açaí na Garrafa",
      tagline: "400 ml e 500 ml • A partir de R$ 13,00",
      image: "assets/images/acai-garrafa.jpg",
      route: "#montar/garrafa/400"
    },
    {
      id: "milkshake",
      shortName: "Milk-Shake",
      tagline: "400 ml + Chantilly • R$ 17,00",
      image: "assets/images/milkshake.jpg",
      route: "#montar/milkshake/400"
    }
  ];

  const PRICE_SUMMARY = [
    { product: "Brisa Supremo", size: "200 ml", price: 10.0, route: "#montar/supremo/200" },
    { product: "Brisa Supremo", size: "300 ml", price: 16.0, route: "#montar/supremo/300" },
    { product: "Brisa Supremo", size: "500 ml", price: 21.0, route: "#montar/supremo/500" },
    { product: "Açaí na Garrafa", size: "400 ml", price: 13.0, route: "#montar/garrafa/400" },
    { product: "Açaí na Garrafa", size: "500 ml", price: 16.0, route: "#montar/garrafa/500" },
    { product: "Copo Trufado", size: "400 ml", price: 22.0, route: "#premium" },
    { product: "Milk-Shake", size: "400 ml", price: 17.0, route: "#montar/milkshake/400" }
  ];

  return {
    STORE,
    CREAMS,
    FILLINGS_AND_SYRUPS,
    TOPPINGS,
    TOPPINGS_TRAD,
    TOPPINGS_GOURMET,
    FILLINGS,
    FRUITS,
    SYRUPS,
    MILKSHAKE_FLAVORS,
    BUILDER_SIZES,
    PREMIUM_CUPS,
    CATALOG,
    CATEGORIES,
    PRICE_SUMMARY
  };
})();
