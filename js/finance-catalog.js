/**
 * Brisa do Sol Açaí — Catálogo Completo de Insumos (48 itens) & Fichas Técnicas dos 11 Produtos do Cardápio
 * Cobre 100% de todos os cremes (balde 5L), recheios e mousses, 15 acompanhamentos,
 * 3 frutas, 3 caldas, Açaí na Garrafa (400/500 ml), Milk-Shake 400ml (com chantilly e tampa bolha) e embalagens.
 */
window.BRISA_FINANCE_CATALOG = (function () {
  const SUPPLY_CATEGORIES = [
    { id: "cremes", label: "Cremes & Bases", icon: "🍨", color: "#683292" },
    { id: "acomp_trad", label: "Acompanhamentos Clássicos", icon: "🥜", color: "#d97706" },
    { id: "acomp_gour", label: "Acompanhamentos Especiais", icon: "🍫", color: "#9333ea" },
    { id: "recheios_prem", label: "Recheios, Mousses & Premium", icon: "👑", color: "#F83D8E" },
    { id: "frutas", label: "Frutas", icon: "🍌", color: "#15803d" },
    { id: "coberturas", label: "Caldas & Coberturas", icon: "🍓", color: "#e11d48" },
    { id: "embalagens", label: "Embalagens & Descartáveis", icon: "📦", color: "#0284c7" },
    { id: "operacional", label: "Operacional & Outros", icon: "⚡", color: "#475569" }
  ];

  // Todos os 46 insumos utilizados em todos os itens presentes no cardápio atual
  const DEFAULT_SUPPLIES = [
    // 1. Cremes & Bases (13 itens — 10 sabores de creme em balde/caixa 5 L + bases e chantilly p/ Milk-Shake)
    {
      id: "creme-acai",
      category: "cremes",
      name: "Açaí (Creme Base)",
      packLabel: "Caixa / Balde 5 L",
      defaultPrice: 65.0,
      defaultYield: 25,
      portionLabel: "porção 200 ml",
      usedIn: "Brisa Supremo (200/300/500 ml) e Copos Trufados 400 ml"
    },
    {
      id: "creme-cupuacu",
      category: "cremes",
      name: "Cupuaçu",
      packLabel: "Caixa / Balde 5 L",
      defaultPrice: 64.0,
      defaultYield: 25,
      portionLabel: "porção 200 ml",
      usedIn: "Brisa Supremo e Copo Trufado (opção de creme)"
    },
    {
      id: "creme-ninho",
      category: "cremes",
      name: "Ninho",
      packLabel: "Caixa / Balde 5 L",
      defaultPrice: 62.5,
      defaultYield: 25,
      portionLabel: "porção 200 ml",
      usedIn: "Brisa Supremo e Copo Trufado (opção de creme)"
    },
    {
      id: "creme-ninho-trufado",
      category: "cremes",
      name: "Ninho Trufado",
      packLabel: "Caixa / Balde 5 L",
      defaultPrice: 66.0,
      defaultYield: 25,
      portionLabel: "porção 200 ml",
      usedIn: "Brisa Supremo e Copo Trufado (opção de creme)"
    },
    {
      id: "creme-tapioca",
      category: "cremes",
      name: "Tapioca",
      packLabel: "Caixa / Balde 5 L",
      defaultPrice: 59.0,
      defaultYield: 25,
      portionLabel: "porção 200 ml",
      usedIn: "Brisa Supremo e Copo Trufado (opção de creme)"
    },
    {
      id: "creme-abacaxi-suico",
      category: "cremes",
      name: "Abacaxi Suíço",
      packLabel: "Caixa / Balde 5 L",
      defaultPrice: 59.0,
      defaultYield: 25,
      portionLabel: "porção 200 ml",
      usedIn: "Brisa Supremo e Copo Trufado (opção de creme)"
    },
    {
      id: "creme-floresta-negra",
      category: "cremes",
      name: "Floresta Negra",
      packLabel: "Caixa / Balde 5 L",
      defaultPrice: 62.0,
      defaultYield: 25,
      portionLabel: "porção 200 ml",
      usedIn: "Brisa Supremo e Copo Trufado (opção de creme)"
    },
    {
      id: "creme-chiclete-banana",
      category: "cremes",
      name: "Chiclete com Banana",
      packLabel: "Caixa / Balde 5 L",
      defaultPrice: 57.5,
      defaultYield: 25,
      portionLabel: "porção 200 ml",
      usedIn: "Brisa Supremo e Copo Trufado (opção de creme)"
    },
    {
      id: "creme-babaloo",
      category: "cremes",
      name: "Morango ou Babaloo",
      packLabel: "Caixa / Balde 5 L",
      defaultPrice: 57.5,
      defaultYield: 25,
      portionLabel: "porção 200 ml",
      usedIn: "Brisa Supremo e Copo Trufado (opção de creme)"
    },
    {
      id: "creme-menta",
      category: "cremes",
      name: "Menta com Chocolate",
      packLabel: "Caixa / Balde 5 L",
      defaultPrice: 60.0,
      defaultYield: 25,
      portionLabel: "porção 200 ml",
      usedIn: "Brisa Supremo e Copo Trufado (opção de creme)"
    },
    {
      id: "base-leite-shake",
      category: "cremes",
      name: "Leite Integral / Base p/ Milk-Shake",
      packLabel: "Caixa c/ 12 L",
      defaultPrice: 62.0,
      defaultYield: 60,
      portionLabel: "porção 200 ml",
      usedIn: "Milk-Shake 400 ml (Morango, Chocolate e Maltine)"
    },
    {
      id: "base-sorvete-shake",
      category: "cremes",
      name: "Sorvete / Saborizante Milk-Shake (Morango, Choc., Maltine)",
      packLabel: "Caixa / Balde 5 L",
      defaultPrice: 58.0,
      defaultYield: 25,
      portionLabel: "porção 200 ml",
      usedIn: "Milk-Shake 400 ml (copo tampa bolha)"
    },
    {
      id: "chantilly-shake",
      category: "cremes",
      name: "Chantilly p/ Milk-Shake",
      packLabel: "Caixa 1 L (Chantilly)",
      defaultPrice: 24.0,
      defaultYield: 25,
      portionLabel: "cobertura p/ 1 copo",
      usedIn: "Milk-Shake 400 ml (acompanha Chantilly)"
    },

    // 2. Acompanhamentos Clássicos (11 itens)
    {
      id: "acomp-leite-po",
      category: "acomp_trad",
      name: "Leite em pó",
      packLabel: "Pacote 1 kg",
      defaultPrice: 36.0,
      defaultYield: 50,
      portionLabel: "porção 20 g",
      usedIn: "Brisa Supremo (200/300/500 ml) e Copo Trufado"
    },
    {
      id: "acomp-farinha-lactea",
      category: "acomp_trad",
      name: "Farinha Láctea",
      packLabel: "Pacote 1 kg",
      defaultPrice: 26.0,
      defaultYield: 50,
      portionLabel: "porção 20 g",
      usedIn: "Brisa Supremo (200/300/500 ml) e Copo Trufado"
    },
    {
      id: "acomp-mms",
      category: "acomp_trad",
      name: "M&M",
      packLabel: "Pacote 1 kg",
      defaultPrice: 64.0,
      defaultYield: 50,
      portionLabel: "porção 20 g",
      usedIn: "Brisa Supremo (200/300/500 ml) e Copo Trufado"
    },
    {
      id: "acomp-jujuba",
      category: "acomp_trad",
      name: "Jujuba",
      packLabel: "Pacote 1 kg",
      defaultPrice: 18.0,
      defaultYield: 50,
      portionLabel: "porção 20 g",
      usedIn: "Brisa Supremo (200/300/500 ml) e Copo Trufado"
    },
    {
      id: "acomp-sucrilho",
      category: "acomp_trad",
      name: "Sucrilhos",
      packLabel: "Pacote 1 kg",
      defaultPrice: 24.0,
      defaultYield: 50,
      portionLabel: "porção 20 g",
      usedIn: "Brisa Supremo (200/300/500 ml) e Copo Trufado"
    },
    {
      id: "acomp-granola",
      category: "acomp_trad",
      name: "Granola",
      packLabel: "Pacote 1 kg",
      defaultPrice: 22.0,
      defaultYield: 40,
      portionLabel: "porção 25 g",
      usedIn: "Brisa Supremo (200/300/500 ml) e Copo Trufado"
    },
    {
      id: "acomp-pacoca",
      category: "acomp_trad",
      name: "Paçoca",
      packLabel: "Pote c/ 50 un",
      defaultPrice: 22.0,
      defaultYield: 50,
      portionLabel: "1 unidade",
      usedIn: "Brisa Supremo (200/300/500 ml) e Copo Trufado"
    },
    {
      id: "acomp-chocoball",
      category: "acomp_trad",
      name: "Chocoball",
      packLabel: "Pacote 1 kg",
      defaultPrice: 28.0,
      defaultYield: 50,
      portionLabel: "porção 20 g",
      usedIn: "Brisa Supremo (200/300/500 ml) e Copo Trufado"
    },
    {
      id: "acomp-amendoim",
      category: "acomp_trad",
      name: "Amendoim",
      packLabel: "Pacote 1 kg",
      defaultPrice: 22.0,
      defaultYield: 50,
      portionLabel: "porção 20 g",
      usedIn: "Brisa Supremo, Copo Trufado e Ferrero Rocher"
    },
    {
      id: "acomp-aveia",
      category: "acomp_trad",
      name: "Aveia em Flocos",
      packLabel: "Pacote 1 kg",
      defaultPrice: 14.0,
      defaultYield: 50,
      portionLabel: "porção 20 g",
      usedIn: "Brisa Supremo (200/300/500 ml) e Copo Trufado"
    },
    {
      id: "acomp-coco-ralado",
      category: "acomp_trad",
      name: "Coco Ralado",
      packLabel: "Pacote 1 kg",
      defaultPrice: 32.0,
      defaultYield: 50,
      portionLabel: "porção 20 g",
      usedIn: "Brisa Supremo (200/300/500 ml) e Copo Trufado"
    },

    // 3. Acompanhamentos Especiais (4 itens)
    {
      id: "gour-ovomaltine",
      category: "acomp_gour",
      name: "Ovomaltine",
      packLabel: "Pacote 1 kg",
      defaultPrice: 48.0,
      defaultYield: 50,
      portionLabel: "porção 20 g",
      usedIn: "Brisa Supremo, Copo Trufado e Milk-Shake Maltine"
    },
    {
      id: "gour-gotas-choc",
      category: "acomp_gour",
      name: "Gotas de Chocolate",
      packLabel: "Pacote 1 kg",
      defaultPrice: 38.0,
      defaultYield: 45,
      portionLabel: "porção 22 g",
      usedIn: "Brisa Supremo (200/300/500 ml) e Copo Trufado"
    },
    {
      id: "gour-canudinho",
      category: "acomp_gour",
      name: "Canudinho",
      packLabel: "Balde c/ 100 un",
      defaultPrice: 28.0,
      defaultYield: 50,
      portionLabel: "2 unidades",
      usedIn: "Brisa Supremo (200/300/500 ml) e Copo Trufado"
    },
    {
      id: "gour-bis",
      category: "acomp_gour",
      name: "Bis",
      packLabel: "4 Caixas (80 un)",
      defaultPrice: 26.0,
      defaultYield: 40,
      portionLabel: "2 unidades",
      usedIn: "Brisa Supremo (200/300/500 ml) e Copo Trufado"
    },

    // 4. Recheios, Mousses & Linha Premium (6 itens)
    {
      id: "rech-avela",
      category: "recheios_prem",
      name: "Recheio de Avelã",
      packLabel: "Balde 3 kg",
      defaultPrice: 96.0,
      defaultYield: 60,
      portionLabel: "porção 50 g",
      usedIn: "Brisa Supremo, Ferrero Rocher e Supremo Maracujá"
    },
    {
      id: "rech-pistache",
      category: "recheios_prem",
      name: "Recheio de Pistache",
      packLabel: "Balde 1 kg",
      defaultPrice: 95.0,
      defaultYield: 25,
      portionLabel: "porção 40 g",
      usedIn: "Brisa Supremo e Copo Tentação de Pistache 400 ml"
    },
    {
      id: "prem-creme-leitinho",
      category: "recheios_prem",
      name: "Recheio de Leitinho",
      packLabel: "Balde / Receita 2 kg",
      defaultPrice: 64.0,
      defaultYield: 35,
      portionLabel: "porção 55 g",
      usedIn: "Brisa Supremo e Copo Trufado Leitinho Gold 400 ml"
    },
    {
      id: "prem-delicia-abacaxi",
      category: "recheios_prem",
      name: "Mousse de Abacaxi (Recheio)",
      packLabel: "Balde / Receita 2 kg",
      defaultPrice: 54.0,
      defaultYield: 35,
      portionLabel: "porção 55 g",
      usedIn: "Brisa Supremo e Copo Trufado Delícia de Abacaxi 400 ml"
    },
    {
      id: "prem-mousse-maracuja",
      category: "recheios_prem",
      name: "Mousse de Maracujá (Recheio)",
      packLabel: "Balde / Receita 2 kg",
      defaultPrice: 58.0,
      defaultYield: 35,
      portionLabel: "porção 55 g",
      usedIn: "Brisa Supremo e Copo Trufado Supremo Maracujá 400 ml"
    },
    {
      id: "prem-bombom-ferrero",
      category: "recheios_prem",
      name: "Bombom Ferrero / Finalização Avelã",
      packLabel: "Caixa c/ 24 un",
      defaultPrice: 56.0,
      defaultYield: 24,
      portionLabel: "1 unidade",
      usedIn: "Copo Trufado Ferrero Rocher 400 ml"
    },

    // 5. Frutas (3 itens)
    {
      id: "fruta-banana",
      category: "frutas",
      name: "Banana",
      packLabel: "Dúzia (~1,5 kg)",
      defaultPrice: 10.0,
      defaultYield: 15,
      portionLabel: "porção fatiada",
      usedIn: "Brisa Supremo (200/300/500 ml) e Copo Trufado"
    },
    {
      id: "fruta-uva",
      category: "frutas",
      name: "Uva",
      packLabel: "Bandeja 500 g",
      defaultPrice: 12.0,
      defaultYield: 12,
      portionLabel: "porção 40 g",
      usedIn: "Brisa Supremo (200/300/500 ml) e Copo Trufado"
    },
    {
      id: "fruta-abacaxi-cremoso",
      category: "frutas",
      name: "Abacaxi Cremoso",
      packLabel: "Pote / Receita 1 kg",
      defaultPrice: 24.0,
      defaultYield: 20,
      portionLabel: "porção 50 g",
      usedIn: "Brisa Supremo (200/300/500 ml) e Copo Trufado"
    },

    // 6. Caldas & Coberturas (3 itens)
    {
      id: "cob-morango",
      category: "coberturas",
      name: "Calda de Morango",
      packLabel: "Frasco 1,3 kg",
      defaultPrice: 22.0,
      defaultYield: 50,
      portionLabel: "porção 25 g",
      usedIn: "Brisa Supremo e Milk-Shake Morango"
    },
    {
      id: "cob-chocolate",
      category: "coberturas",
      name: "Calda de Chocolate",
      packLabel: "Frasco 1,3 kg",
      defaultPrice: 24.0,
      defaultYield: 50,
      portionLabel: "porção 25 g",
      usedIn: "Brisa Supremo e Milk-Shake Chocolate / Maltine"
    },
    {
      id: "cob-leite-condensado",
      category: "coberturas",
      name: "Leite Condensado",
      packLabel: "Caixa 395 g",
      defaultPrice: 6.5,
      defaultYield: 10,
      portionLabel: "porção 40 g",
      usedIn: "Brisa Supremo (200/300/500 ml)"
    },

    // 7. Embalagens & Descartáveis (6 itens)
    {
      id: "emb-isopor-200",
      category: "embalagens",
      name: "Pote de Isopor 200 ml c/ Tampa",
      packLabel: "Fardo c/ 100 un",
      defaultPrice: 34.0,
      defaultYield: 100,
      portionLabel: "1 pote + tampa",
      usedIn: "Brisa Supremo 200 ml"
    },
    {
      id: "emb-isopor-300",
      category: "embalagens",
      name: "Pote de Isopor 300 ml c/ Tampa",
      packLabel: "Fardo c/ 100 un",
      defaultPrice: 42.0,
      defaultYield: 100,
      portionLabel: "1 pote + tampa",
      usedIn: "Brisa Supremo 300 ml"
    },
    {
      id: "emb-isopor-500",
      category: "embalagens",
      name: "Pote de Isopor 500 ml c/ Tampa",
      packLabel: "Fardo c/ 100 un",
      defaultPrice: 54.0,
      defaultYield: 100,
      portionLabel: "1 pote + tampa",
      usedIn: "Brisa Supremo 500 ml"
    },
    {
      id: "emb-garrafa-400",
      category: "embalagens",
      name: "Garrafa Plástica 400 ml c/ Tampa + Rótulo",
      packLabel: "Fardo c/ 100 un",
      defaultPrice: 95.0,
      defaultYield: 100,
      portionLabel: "1 garrafa",
      usedIn: "Açaí na Garrafa 400 ml"
    },
    {
      id: "emb-garrafa-500",
      category: "embalagens",
      name: "Garrafa Plástica 500 ml c/ Tampa + Rótulo",
      packLabel: "Fardo c/ 100 un",
      defaultPrice: 110.0,
      defaultYield: 100,
      portionLabel: "1 garrafa",
      usedIn: "Açaí na Garrafa 500 ml"
    },
    {
      id: "emb-copo-bolha-400",
      category: "embalagens",
      name: "Copo 400 ml c/ Tampa Bolha (Milk-Shake)",
      packLabel: "Fardo c/ 50 un",
      defaultPrice: 52.0,
      defaultYield: 50,
      portionLabel: "1 copo + tampa bolha",
      usedIn: "Milk-Shake 400 ml com Chantilly"
    },
    {
      id: "emb-copo-premium-400",
      category: "embalagens",
      name: "Copo Transparente 400 ml c/ Tampa (Copo Trufado)",
      packLabel: "Fardo c/ 50 un",
      defaultPrice: 48.0,
      defaultYield: 50,
      portionLabel: "1 copo + tampa",
      usedIn: "Todos os 5 Copos Trufados da Linha Premium 400 ml"
    },
    {
      id: "emb-kit-descartaveis",
      category: "embalagens",
      name: "Colheres, Canudos, Guardanapos e Sacolas",
      packLabel: "Kit p/ 100 pedidos",
      defaultPrice: 28.0,
      defaultYield: 100,
      portionLabel: "1 kit expedição",
      usedIn: "Todos os itens do cardápio (Retirada e Delivery)"
    }
  ];

  // Helpers para calcular custo unitário de um insumo ou média de uma categoria
  function getSupplyEffective(supply, customCosts) {
    const custom = (customCosts && customCosts[supply.id]) || {};
    const price = custom.price !== undefined && custom.price !== null && custom.price !== "" ? Number(custom.price) : supply.defaultPrice;
    const yieldQty = Math.max(1, Number(custom.yieldQty || supply.defaultYield || 1));
    const packLabel = custom.packLabel || supply.packLabel;
    return {
      ...supply,
      price: isFinite(price) && price >= 0 ? price : supply.defaultPrice,
      yieldQty,
      packLabel,
      unitCost: (isFinite(price) && price >= 0 ? price : supply.defaultPrice) / yieldQty,
      isCustom: custom.price !== undefined || custom.yieldQty !== undefined
    };
  }

  function getResolvedSupplies(customCosts) {
    return DEFAULT_SUPPLIES.map((s) => getSupplyEffective(s, customCosts));
  }

  function avgCategoryUnitCost(resolvedMap, categoryId, excludeIds) {
    const excluded = new Set(excludeIds || []);
    const list = Object.values(resolvedMap).filter(
      (s) => s.category === categoryId && !excluded.has(s.id)
    );
    if (!list.length) return 0;
    return list.reduce((acc, s) => acc + s.unitCost, 0) / list.length;
  }

  function avgAllToppings(m) {
    const trad = avgCategoryUnitCost(m, "acomp_trad");
    const gour = avgCategoryUnitCost(m, "acomp_gour");
    return (trad * 11 + gour * 4) / 15;
  }

  function avgFillingsAndSyrups(m) {
    const items = [
      m["rech-avela"].unitCost,
      m["rech-pistache"].unitCost,
      m["prem-creme-leitinho"].unitCost,
      m["prem-delicia-abacaxi"].unitCost,
      m["prem-mousse-maracuja"].unitCost,
      m["cob-morango"].unitCost,
      m["cob-chocolate"].unitCost,
      m["cob-leite-condensado"].unitCost
    ];
    return items.reduce((a, b) => a + b, 0) / items.length;
  }

  const NON_CREAM_IDS = ["base-leite-shake", "base-sorvete-shake", "chantilly-shake"];

  // Fichas técnicas completas de TODOS os 9 produtos presentes no cardápio atual
  const MENU_RECIPES = [
    {
      productId: "supremo-200",
      name: "Brisa Supremo 200 ml",
      categoryLabel: "Brisa Supremo",
      salePrice: 10.0,
      compositionText: "Isopor 200 ml + 2 Cremes + 3 Acompanhamentos + 1 Recheio/Calda + 1 Fruta + Kit",
      calcCost: (m) =>
        m["emb-isopor-200"].unitCost +
        0.95 * avgCategoryUnitCost(m, "cremes", NON_CREAM_IDS) +
        3 * avgAllToppings(m) * 0.75 +
        1 * avgFillingsAndSyrups(m) * 0.7 +
        1 * avgCategoryUnitCost(m, "frutas") * 0.8 +
        m["emb-kit-descartaveis"].unitCost
    },
    {
      productId: "supremo-300",
      name: "Brisa Supremo 300 ml",
      categoryLabel: "Brisa Supremo",
      salePrice: 16.0,
      compositionText: "Isopor 300 ml + 2 Cremes + 3 Acompanhamentos + 1 Recheio/Calda + 1 Fruta + Kit",
      calcCost: (m) =>
        m["emb-isopor-300"].unitCost +
        1.45 * avgCategoryUnitCost(m, "cremes", NON_CREAM_IDS) +
        3 * avgAllToppings(m) +
        1 * avgFillingsAndSyrups(m) +
        1 * avgCategoryUnitCost(m, "frutas") +
        m["emb-kit-descartaveis"].unitCost
    },
    {
      productId: "supremo-500",
      name: "Brisa Supremo 500 ml",
      categoryLabel: "Brisa Supremo",
      salePrice: 21.0,
      compositionText: "Isopor 500 ml + 2 Cremes + 3 Acompanhamentos + 1 Recheio/Calda + 1 Fruta + Kit",
      calcCost: (m) =>
        m["emb-isopor-500"].unitCost +
        2.25 * avgCategoryUnitCost(m, "cremes", NON_CREAM_IDS) +
        3 * avgAllToppings(m) * 1.15 +
        1 * avgFillingsAndSyrups(m) * 1.15 +
        1 * avgCategoryUnitCost(m, "frutas") * 1.15 +
        m["emb-kit-descartaveis"].unitCost
    },
    {
      productId: "garrafa-400",
      name: "Açaí na Garrafa 400 ml",
      categoryLabel: "Açaí na Garrafa",
      salePrice: 13.0,
      compositionText: "Garrafa 400 ml + Cremes (até 2 sab.) + Leite em Pó + Leite Condensado + Kit",
      calcCost: (m) =>
        m["emb-garrafa-400"].unitCost +
        1.75 * avgCategoryUnitCost(m, "cremes", NON_CREAM_IDS) +
        1.2 * m["acomp-leite-po"].unitCost +
        1.2 * m["cob-leite-condensado"].unitCost +
        m["emb-kit-descartaveis"].unitCost
    },
    {
      productId: "garrafa-500",
      name: "Açaí na Garrafa 500 ml",
      categoryLabel: "Açaí na Garrafa",
      salePrice: 16.0,
      compositionText: "Garrafa 500 ml + Cremes (até 2 sab.) + Leite em Pó + Leite Condensado + Kit",
      calcCost: (m) =>
        m["emb-garrafa-500"].unitCost +
        2.2 * avgCategoryUnitCost(m, "cremes", NON_CREAM_IDS) +
        1.5 * m["acomp-leite-po"].unitCost +
        1.5 * m["cob-leite-condensado"].unitCost +
        m["emb-kit-descartaveis"].unitCost
    },
    {
      productId: "milkshake-400",
      name: "Milk-Shake 400 ml (Tampa Bolha + Chantilly)",
      categoryLabel: "Milk-Shake",
      salePrice: 17.0,
      compositionText: "Copo 400 ml Tampa Bolha + Sorvete/Sabor (Morango/Choc./Maltine) + Leite + Chantilly + Calda + Kit",
      calcCost: (m) =>
        m["emb-copo-bolha-400"].unitCost +
        1.25 * m["base-sorvete-shake"].unitCost +
        0.9 * m["base-leite-shake"].unitCost +
        1.0 * m["chantilly-shake"].unitCost +
        1.0 * avgCategoryUnitCost(m, "coberturas") +
        m["emb-kit-descartaveis"].unitCost
    },
    {
      productId: "premium-ferrero",
      name: "Ferrero Rocher (Copo Trufado 400 ml)",
      categoryLabel: "Linha Premium",
      salePrice: 22.0,
      compositionText: "Copo 400 ml + Trufado Avelã + 2 Cremes + 1 Fruta + 1 Acomp. + Bombom Ferrero + Kit",
      calcCost: (m) =>
        m["emb-copo-premium-400"].unitCost +
        1.2 * avgCategoryUnitCost(m, "cremes", NON_CREAM_IDS) +
        2.0 * m["rech-avela"].unitCost +
        1.0 * avgCategoryUnitCost(m, "frutas") +
        1.0 * avgAllToppings(m) +
        1.0 * m["prem-bombom-ferrero"].unitCost +
        m["emb-kit-descartaveis"].unitCost
    },
    {
      productId: "premium-maracuja",
      name: "Supremo Maracujá (Copo Trufado 400 ml)",
      categoryLabel: "Linha Premium",
      salePrice: 22.0,
      compositionText: "Copo 400 ml + Trufado Maracujá/Avelã + 2 Cremes + 1 Fruta + 1 Acomp. + Kit",
      calcCost: (m) =>
        m["emb-copo-premium-400"].unitCost +
        1.2 * avgCategoryUnitCost(m, "cremes", NON_CREAM_IDS) +
        2.2 * m["prem-mousse-maracuja"].unitCost +
        0.8 * m["rech-avela"].unitCost +
        1.0 * avgCategoryUnitCost(m, "frutas") +
        1.0 * avgAllToppings(m) +
        m["emb-kit-descartaveis"].unitCost
    },
    {
      productId: "premium-leitinho",
      name: "Leitinho Gold (Copo Trufado 400 ml)",
      categoryLabel: "Linha Premium",
      salePrice: 22.0,
      compositionText: "Copo 400 ml + Trufado Leitinho + 2 Cremes + 1 Fruta + 1 Acomp. + Leite em Pó + Kit",
      calcCost: (m) =>
        m["emb-copo-premium-400"].unitCost +
        1.2 * avgCategoryUnitCost(m, "cremes", NON_CREAM_IDS) +
        2.2 * m["prem-creme-leitinho"].unitCost +
        1.0 * m["acomp-leite-po"].unitCost +
        1.0 * avgCategoryUnitCost(m, "frutas") +
        1.0 * avgAllToppings(m) +
        m["emb-kit-descartaveis"].unitCost
    },
    {
      productId: "premium-abacaxi",
      name: "Delícia de Abacaxi (Copo Trufado 400 ml)",
      categoryLabel: "Linha Premium",
      salePrice: 22.0,
      compositionText: "Copo 400 ml + Trufado Abacaxi + 2 Cremes + 1 Fruta + 1 Acomp. + Kit",
      calcCost: (m) =>
        m["emb-copo-premium-400"].unitCost +
        1.2 * avgCategoryUnitCost(m, "cremes", NON_CREAM_IDS) +
        2.4 * m["prem-delicia-abacaxi"].unitCost +
        1.0 * avgCategoryUnitCost(m, "frutas") +
        1.0 * avgAllToppings(m) +
        m["emb-kit-descartaveis"].unitCost
    },
    {
      productId: "premium-pistache",
      name: "Tentação de Pistache (Copo Trufado 400 ml)",
      categoryLabel: "Linha Premium",
      salePrice: 22.0,
      compositionText: "Copo 400 ml + Trufado Pistache + 2 Cremes + 1 Fruta + 1 Acomp. + Kit",
      calcCost: (m) =>
        m["emb-copo-premium-400"].unitCost +
        1.2 * avgCategoryUnitCost(m, "cremes", NON_CREAM_IDS) +
        2.2 * m["rech-pistache"].unitCost +
        1.0 * avgCategoryUnitCost(m, "frutas") +
        1.0 * avgAllToppings(m) +
        m["emb-kit-descartaveis"].unitCost
    }
  ];

  function computeMenuCosts(customCosts) {
    const resolved = getResolvedSupplies(customCosts);
    const map = {};
    resolved.forEach((s) => {
      map[s.id] = s;
    });

    return MENU_RECIPES.map((r) => {
      const cmv = Number(r.calcCost(map).toFixed(2));
      const profit = Number((r.salePrice - cmv).toFixed(2));
      const marginPct = r.salePrice > 0 ? (profit / r.salePrice) * 100 : 0;
      return {
        ...r,
        cmv,
        profit,
        marginPct
      };
    });
  }

  function estimateOrderItemCmv(orderItem, menuCostMap) {
    if (!orderItem) return 0;
    const qty = Math.max(1, Number(orderItem.qty || 1));
    const unitPrice = Number(orderItem.unitPrice || 0);
    const pid = String(orderItem.productId || "");
    const nameLower = String(orderItem.name || "").toLowerCase();

    let recipe = menuCostMap[pid];
    if (!recipe) {
      // Mapeia também pedidos históricos (tradicional, gourmet, garrafa, milkshake 500)
      if (nameLower.includes("ferrero")) recipe = menuCostMap["premium-ferrero"];
      else if (nameLower.includes("maracuj")) recipe = menuCostMap["premium-maracuja"];
      else if (nameLower.includes("leitinho")) recipe = menuCostMap["premium-leitinho"];
      else if (nameLower.includes("abacaxi")) recipe = menuCostMap["premium-abacaxi"];
      else if (nameLower.includes("pistache")) recipe = menuCostMap["premium-pistache"];
      else if (nameLower.includes("milk")) recipe = menuCostMap["milkshake-400"];
      else if (nameLower.includes("garrafa") && nameLower.includes("500")) recipe = menuCostMap["garrafa-500"];
      else if (nameLower.includes("garrafa")) recipe = menuCostMap["garrafa-400"];
      else if (nameLower.includes("500") || pid.endsWith("-500")) recipe = menuCostMap["supremo-500"];
      else if (nameLower.includes("300") || pid.endsWith("-300") || nameLower.includes("400")) recipe = menuCostMap["supremo-300"];
      else if (nameLower.includes("200") || pid.endsWith("-200")) recipe = menuCostMap["supremo-200"];
    }

    if (!recipe) {
      return Number((unitPrice * 0.45 * qty).toFixed(2));
    }

    // Se o cliente adicionou extras (+R$ 2,00 cada), estima ~40% de custo dos ingredientes extras
    const extrasDelta = Math.max(0, unitPrice - recipe.salePrice);
    const unitCmv = recipe.cmv + extrasDelta * 0.4;
    return Number((unitCmv * qty).toFixed(2));
  }

  return {
    SUPPLY_CATEGORIES,
    DEFAULT_SUPPLIES,
    MENU_RECIPES,
    getSupplyEffective,
    getResolvedSupplies,
    computeMenuCosts,
    estimateOrderItemCmv
  };
})();
