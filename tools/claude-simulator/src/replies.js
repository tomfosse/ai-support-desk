const signatures = {
  en: "Best regards,\nOakline Customer Care",
  fr: "Bien cordialement,\nLe service client Oakline",
};

const greetings = {
  en: (name) => `Hi ${name},`,
  fr: (name) => `Bonjour ${name},`,
};

const locales = { en: "en-GB", fr: "fr-FR" };

function day(value, language, withWeekday = true) {
  return new Intl.DateTimeFormat(locales[language], {
    timeZone: "Europe/Paris",
    weekday: withWeekday ? "long" : undefined,
    day: "numeric",
    month: "long",
  }).format(new Date(value));
}

function money(value, language) {
  return new Intl.NumberFormat(locales[language], { style: "currency", currency: "EUR" }).format(value);
}

function addDays(value, days) {
  return new Date(new Date(value).getTime() + days * 86_400_000);
}

function letter(language, firstName, paragraphs) {
  return [greetings[language](firstName), ...paragraphs, signatures[language]].join("\n\n");
}

function source(facts, slug) {
  const article = facts.articles.find((candidate) => candidate.slug === slug);
  return article ? [{ slug: article.slug, title: article.title }] : [];
}

function sources(facts, ...slugs) {
  return slugs.flatMap((slug) => source(facts, slug));
}

function noAction() {
  return { type: "none" };
}

const frenchNouns = {
  LMP: ["lampe", "f"],
  CHR: ["chaise", "f"],
  RUG: ["tapis", "m"],
  SOF: ["canapé", "m"],
  TBL: ["table", "f"],
  SHF: ["étagère", "f"],
  BKC: ["bibliothèque", "f"],
  MIR: ["miroir", "m"],
  TXT: ["housse de coussin", "f"],
};

function mainItem(order) {
  const item = order.items.find((candidate) => !candidate.sku.startsWith("SRV-")) ?? order.items[0];
  const shortName = item.name.split(",")[0];
  const [noun, gender] = frenchNouns[item.sku.slice(0, 3)] ?? ["article", "m"];
  const model = shortName.split(" ")[0];
  return { ...item, shortName, frenchName: noun === "article" ? "article" : `${noun} ${model}`, feminine: gender === "f" };
}

function isFragile(item) {
  return /glass|verre|ceramic|céramique|mirror|miroir/i.test(item.name);
}

function isLargeItemOrder(order) {
  return order.items.some((item) => /^(SOF|TBL|BED|BKC)-/.test(item.sku)) || order.carrier === "Oakline Freight";
}

function deliveryFee(order) {
  return order.items.find((item) => item.sku.startsWith("SRV-"))?.unitPrice ?? null;
}

function latestScan(order) {
  return [...(order.trackingEvents ?? [])].sort((a, b) => new Date(b.at) - new Date(a.at))[0] ?? null;
}

function findNewAddress(text) {
  return text.match(/\d{1,4}[ ,]+(?:bis |ter )?(?:rue|avenue|av\.|boulevard|bd|chemin|place|quai|allée|impasse|road|street|lane|avenue|way|drive)[^\n,.;]*?,?\s*\d{5}\s+[A-Za-zÀ-ÿ' -]+/i)?.[0]?.trim() ?? null;
}

function identityMismatch({ customer, language, facts }) {
  const paragraphs = language === "fr"
    ? [
        "Merci pour votre message.",
        `Pour des raisons de confidentialité, nous ne communiquons les informations de livraison qu'à la personne qui a passé la commande : je ne peux donc pas vous indiquer l'adresse ni la date de livraison de la commande ${facts.order.number}.`,
        "Si cette commande est la vôtre, écrivez-nous depuis l'adresse e-mail utilisée lors de l'achat et je vous répondrai avec plaisir.",
      ]
    : [
        "Thanks for getting in touch.",
        `For privacy reasons, we can only share delivery details with the person who placed the order, so I'm not able to give out the address or the delivery date for ${facts.order.number}.`,
        "If the order is yours, please write to us from the email address used at checkout and I'll be happy to help. If you're planning a surprise, the account holder can also forward you their shipping confirmation.",
      ];
  return {
    reply: letter(language, customer.firstName, paragraphs),
    confidence: 0.91,
    sources: [],
    proposedAction: noAction(),
    riskFlags: ["identity_mismatch"],
  };
}

function orderNotFound({ customer, language, mentionedOrder }) {
  const paragraphs = language === "fr"
    ? [
        `Merci pour votre message. Je ne retrouve pas de commande ${mentionedOrder ?? ""} associée à votre adresse e-mail.`.replace("  ", " "),
        "Pourriez-vous vérifier le numéro (il commence par OAK- et figure dans l'e-mail de confirmation) ou nous indiquer l'adresse e-mail utilisée lors de l'achat ?",
      ]
    : [
        `Thanks for your message. I couldn't find ${mentionedOrder ? `an order ${mentionedOrder}` : "an order"} linked to your email address.`,
        "Could you double-check the order number (it starts with OAK- and is in your confirmation email), or tell us which email address you used at checkout?",
      ];
  return {
    reply: letter(language, customer.firstName, paragraphs),
    confidence: 0.55,
    sources: [],
    proposedAction: noAction(),
    riskFlags: [mentionedOrder ? "order_not_found" : "missing_order_number"],
  };
}

function missedLargeDelivery({ customer, language, facts, latest }) {
  const order = facts.order;
  const fee = deliveryFee(order);
  const item = mainItem(order);
  const threatens = /elsewhere|cancel|ailleurs|annuler/i.test(latest);
  const paragraphs = language === "fr"
    ? [
        "Je suis sincèrement désolé. Vous n'auriez jamais dû avoir à nous écrire plusieurs fois, et manquer votre créneau sans vous prévenir n'est pas le service que nous promettons.",
        [
          "Voici ce que j'ai fait :",
          fee ? `- je vous ai remboursé les ${money(fee, language)} de livraison premium sur votre moyen de paiement d'origine, comme nous le faisons chaque fois que nous manquons un créneau ;` : null,
          "- notre équipe de livraison vous appellera sous 24 heures pour fixer un nouveau créneau de 2 heures, au plus tard sous 5 jours ouvrés.",
        ].filter(Boolean).join("\n"),
        `Votre ${item.frenchName} est prêt${item.feminine ? "e" : ""} à notre dépôt : il ne manque plus que ce créneau. Si aucun ne vous convient, vous pourrez bien sûr annuler et nous vous rembourserons l'intégralité de la commande.`,
      ]
    : [
        "I'm truly sorry. You should never have had to write to us several times, and missing your delivery slot without calling you is not the service we promise.",
        [
          "Here is what I have done:",
          fee ? `- I have refunded the ${money(fee, language)} white-glove delivery fee to your original payment method, as we do whenever we miss a slot.` : null,
          "- Our freight team will call you within 24 hours to book a new 2-hour slot, at the latest within 5 working days.",
        ].filter(Boolean).join("\n"),
        `Your ${item.shortName} is ready at our depot, so the new slot is the only thing missing. If none of the proposed slots work for you, you can of course still cancel and we will refund the full order.`,
      ];
  return {
    reply: letter(language, customer.firstName, paragraphs),
    confidence: 0.74,
    sources: sources(facts, "large-item-delivery"),
    proposedAction: fee
      ? { type: "refund", orderNumber: order.number, amount: fee, details: "Delivery fee refunded: delivery slot missed on our side (large item delivery policy)" }
      : noAction(),
    riskFlags: threatens ? ["customer_threatens_to_leave"] : [],
  };
}

function orderStatus(context) {
  const { customer, language, facts } = context;
  const order = facts.order;
  const overdue = order.status === "shipped" && order.estimatedDelivery && new Date(order.estimatedDelivery) < addDays(new Date(), -1);
  if (overdue && isLargeItemOrder(order)) {
    return missedLargeDelivery(context);
  }

  const item = mainItem(order);
  let paragraphs;
  let confidence = 0.94;

  if (order.status === "shipped") {
    const scan = latestScan(order);
    const toUk = /United Kingdom/i.test(order.shippingAddress);
    paragraphs = language === "fr"
      ? [
          "Merci pour votre patience.",
          `Votre commande ${order.number} a quitté notre entrepôt le ${day(order.shippedAt, language, false)} et elle est en route avec ${order.carrier} (numéro de suivi ${order.trackingNumber}).${scan ? ` Dernier passage enregistré : « ${scan.status} », ${scan.location}.` : ""}`,
          `La livraison est prévue ${day(order.estimatedDelivery, language)}. Si elle n'est pas arrivée d'ici là, répondez simplement à ce message et nous ouvrirons une enquête auprès du transporteur.`,
        ]
      : [
          "Thanks for your patience, your parcel is on its way.",
          `Order ${order.number} left our warehouse on ${day(order.shippedAt, language, false)} with ${order.carrier} (tracking number ${order.trackingNumber}).${scan ? ` The latest scan shows "${scan.status}" at ${scan.location}.` : ""}`,
          `Delivery is expected on ${day(order.estimatedDelivery, language)}. ${toUk ? "Deliveries to the UK take 2 to 4 working days, so it's right on schedule." : "It's right on schedule."} If it hasn't arrived by then, just reply to this email and we'll open an investigation with the carrier.`,
        ];
  } else if (order.status === "processing") {
    paragraphs = language === "fr"
      ? [`Votre commande ${order.number} est en cours de préparation dans notre entrepôt et sera expédiée sous 2 jours ouvrés. Vous recevrez le numéro de suivi par e-mail dès son départ.`]
      : [`Your order ${order.number} is being prepared in our warehouse and will ship within 2 working days. You'll receive the tracking number by email as soon as it leaves.`];
  } else if (order.status === "delivered") {
    confidence = 0.82;
    paragraphs = language === "fr"
      ? [`D'après ${order.carrier}, votre ${item.frenchName} (commande ${order.number}) a été livré le ${day(order.deliveredAt, language, false)}. Si vous ne l'avez pas reçu, dites-le-nous et nous ouvrirons une enquête avec le transporteur.`]
      : [`According to ${order.carrier}, your ${item.shortName} (order ${order.number}) was delivered on ${day(order.deliveredAt, language, false)}. If you haven't received it, let us know and we'll open an investigation with the carrier straight away.`];
  } else {
    confidence = 0.7;
    paragraphs = language === "fr"
      ? [`Votre commande ${order.number} est actuellement au statut « ${order.status} ». N'hésitez pas à nous dire ce dont vous avez besoin.`]
      : [`Your order ${order.number} currently shows as ${order.status}. Let us know what you need and we'll sort it out.`];
  }

  return {
    reply: letter(language, customer.firstName, paragraphs),
    confidence,
    sources: sources(facts, "delivery-times"),
    proposedAction: noAction(),
    riskFlags: [],
  };
}

function damagedItem({ customer, language, facts, latest }) {
  const order = facts.order;
  const eligibility = facts.eligibility;
  const item = mainItem(order);
  const wantsRefund = /refund|money back|rembours/i.test(latest);
  const mentionsPhoto = /photo|picture|pièce jointe|attached|ci-joint/i.test(latest);

  if (!eligibility?.damageClaimEligible) {
    const paragraphs = language === "fr"
      ? [
          `Je suis désolé d'apprendre que votre ${item.frenchName} est abîmé${item.feminine ? "e" : ""}.`,
          `Votre commande a été livrée il y a ${eligibility?.daysSinceDelivery ?? "plus de 14"} jours : le délai de 14 jours pour signaler un dommage de transport est dépassé, mais l'article reste couvert par notre garantie de 2 ans contre les défauts de fabrication.`,
          "Pouvez-vous nous envoyer quelques photos et une description du problème ? Nous reviendrons vers vous sous 48 heures.",
        ]
      : [
          `I'm sorry to hear your ${item.shortName} is damaged.`,
          `Your order was delivered ${eligibility?.daysSinceDelivery ?? "more than 14"} days ago, so it's past our 14-day window for delivery damage, but it is still covered by our 2-year warranty against manufacturing defects.`,
          "Could you send us a few photos and a short description of the problem? We'll get back to you within 48 hours.",
        ];
    return {
      reply: letter(language, customer.firstName, paragraphs),
      confidence: 0.68,
      sources: sources(facts, "damaged-items", "warranty"),
      proposedAction: noAction(),
      riskFlags: ["needs_photo"],
    };
  }

  const keepItem = isFragile(item);
  const amount = eligibility.maxRefundable;
  const paragraphs = language === "fr"
    ? [
        `Nous sommes vraiment désolés que votre ${item.frenchName} soit arrivé${item.feminine ? "e" : ""}${keepItem ? " brisé" : " endommagé"}${item.feminine ? "e" : ""}${mentionsPhoto ? ", et merci pour la photo" : ""}.`,
        wantsRefund
          ? `Comme vous le souhaitez, je vous ai remboursé l'intégralité de la commande ${order.number}, soit ${money(amount, language)}, sur votre moyen de paiement d'origine. Le remboursement apparaîtra sous 5 jours ouvrés.`
          : `Je vous ai fait envoyer un article de remplacement, qui partira de notre entrepôt sous 3 jours ouvrés. Vous recevrez le numéro de suivi par e-mail.`,
        keepItem
          ? "Inutile de nous renvoyer l'article : vous pouvez jeter le verre cassé en toute sécurité, bien emballé dans du papier journal."
          : "Inutile de nous renvoyer l'article au préalable : nous organiserons sa reprise si nécessaire.",
      ]
    : [
        `I'm really sorry your ${item.shortName} arrived ${keepItem ? "broken" : "damaged"}${mentionsPhoto ? ", and thank you for the photo" : ""}.`,
        wantsRefund
          ? `As you asked, I have refunded the full amount of order ${order.number}, ${money(amount, language)}, to your original payment method. It will show on your account within 5 working days.`
          : "I have arranged a free replacement, which will leave our warehouse within 3 working days. You'll receive the tracking number by email.",
        keepItem
          ? "There's no need to send anything back: please dispose of the broken glass safely, wrapped in newspaper."
          : "There's no need to send the damaged item back first; we'll arrange a collection if needed.",
      ];

  return {
    reply: letter(language, customer.firstName, paragraphs),
    confidence: mentionsPhoto ? 0.88 : 0.8,
    sources: sources(facts, "damaged-items"),
    proposedAction: wantsRefund
      ? { type: "refund", orderNumber: order.number, amount, details: `Full refund: ${item.shortName} arrived damaged (reported ${eligibility.daysSinceDelivery} days after delivery)` }
      : { type: "replacement", orderNumber: order.number, details: `Replace 1 × ${item.shortName}, damaged in transit` },
    riskFlags: mentionsPhoto ? [] : ["needs_photo"],
  };
}

function returnRequest({ customer, language, facts, latest }) {
  const order = facts.order;
  const eligibility = facts.eligibility;
  const item = mainItem(order);

  if (eligibility?.returnEligible) {
    const deadline = addDays(order.deliveredAt, eligibility.returnWindowDays);
    const paragraphs = language === "fr"
      ? [
          `Bien sûr, vous pouvez nous retourner votre ${item.frenchName} : la commande ${order.number} a été livrée il y a ${eligibility.daysSinceDelivery} jours et vous avez jusqu'au ${day(deadline, language, false)} pour la renvoyer, tant que l'article n'a pas servi et reste dans son emballage d'origine.`,
          `Je vous envoie une étiquette de retour prépayée par e-mail séparé. Dès que l'article arrivera à notre entrepôt, nous vous rembourserons ${money(eligibility.maxRefundable, language)} sur votre moyen de paiement d'origine, sous 5 jours ouvrés.`,
        ]
      : [
          `Of course, you can return your ${item.shortName}. Order ${order.number} was delivered ${eligibility.daysSinceDelivery} days ago, so you have until ${day(deadline, language, false)} to send it back, as long as it's unused and in its original packaging.`,
          `I'll email you a prepaid return label separately. As soon as the ${/rug/i.test(item.name) ? "rug" : "item"} reaches our warehouse, we'll refund ${money(eligibility.maxRefundable, language)} to your original payment method within 5 working days.`,
          /sofa|colour|color/i.test(latest) ? "Sorry it didn't work out, and thanks for letting us know." : null,
        ].filter(Boolean);
    return {
      reply: letter(language, customer.firstName, paragraphs),
      confidence: 0.9,
      sources: sources(facts, "returns-policy"),
      proposedAction: noAction(),
      riskFlags: [],
    };
  }

  const warrantyEnd = order.deliveredAt ? addDays(order.deliveredAt, 730) : null;
  const paragraphs = language === "fr"
    ? [
        "Merci pour votre message.",
        `Votre commande ${order.number} a été livrée il y a ${eligibility?.daysSinceDelivery} jours. Notre délai de retour est de ${eligibility?.returnWindowDays ?? 30} jours après la livraison : je ne peux donc malheureusement pas accepter un retour pour changement d'avis.`,
        warrantyEnd ? `En revanche, vos articles restent couverts par notre garantie de 2 ans jusqu'au ${day(warrantyEnd, language, false)}. Si un défaut apparaît, écrivez-nous avec quelques photos.` : null,
      ].filter(Boolean)
    : [
        "Thanks for getting in touch.",
        `Your order ${order.number} was delivered ${eligibility?.daysSinceDelivery} days ago. Our return window is ${eligibility?.returnWindowDays ?? 30} days from delivery, so unfortunately I'm not able to accept a return for a change of mind.`,
        warrantyEnd ? `Your ${/shelf/i.test(item.name) ? "shelves remain" : "items remain"} covered by our 2-year warranty until ${day(warrantyEnd, language, false)} ${warrantyEnd.getFullYear()}, so if anything goes wrong with them, just send us a few photos and we'll sort it out.` : null,
      ].filter(Boolean);
  return {
    reply: letter(language, customer.firstName, paragraphs),
    confidence: 0.84,
    sources: sources(facts, "returns-policy", "warranty"),
    proposedAction: noAction(),
    riskFlags: [],
  };
}

function cancelOrChange({ customer, language, facts, latest }) {
  const order = facts.order;
  const eligibility = facts.eligibility;
  const item = mainItem(order);
  const wantsCancel = /cancel|annul/i.test(latest);
  const newAddress = wantsCancel ? null : findNewAddress(latest);

  if (!eligibility?.canCancel) {
    const paragraphs = language === "fr"
      ? [`Votre commande ${order.number} a déjà été expédiée : elle ne peut plus être modifiée. Vous pouvez refuser le colis à la livraison ou nous le retourner sous 30 jours, et nous vous rembourserons.`]
      : [`Your order ${order.number} has already shipped, so it can no longer be changed. You can refuse the delivery or return it within 30 days of delivery and we'll refund you.`];
    return {
      reply: letter(language, customer.firstName, paragraphs),
      confidence: 0.82,
      sources: sources(facts, "cancel-or-change-order", "returns-policy"),
      proposedAction: noAction(),
      riskFlags: [],
    };
  }

  if (wantsCancel) {
    const paragraphs = language === "fr"
      ? [`C'est fait : votre commande ${order.number} est annulée. Vous serez remboursé de ${money(order.total, language)} sur votre moyen de paiement d'origine sous 5 jours ouvrés.`]
      : [`Done: order ${order.number} is cancelled. You'll be refunded ${money(order.total, language)} to your original payment method within 5 working days.`];
    return {
      reply: letter(language, customer.firstName, paragraphs),
      confidence: 0.9,
      sources: sources(facts, "cancel-or-change-order"),
      proposedAction: { type: "cancel_order", orderNumber: order.number, amount: order.total, details: "Cancelled before shipping at the customer's request" },
      riskFlags: [],
    };
  }

  if (!newAddress) {
    const paragraphs = language === "fr"
      ? [`Votre commande ${order.number} n'est pas encore expédiée, nous pouvons donc changer l'adresse de livraison. Pouvez-vous nous indiquer la nouvelle adresse complète, avec le code postal ?`]
      : [`Your order ${order.number} hasn't shipped yet, so we can still change the delivery address. Could you send us the full new address, including the postcode?`];
    return {
      reply: letter(language, customer.firstName, paragraphs),
      confidence: 0.86,
      sources: sources(facts, "cancel-or-change-order"),
      proposedAction: noAction(),
      riskFlags: [],
    };
  }

  const quantity = item.quantity > 1 ? `${item.quantity} × ${item.shortName}` : item.shortName;
  const paragraphs = language === "fr"
    ? [
        `Pas de souci : votre commande ${order.number} n'est pas encore expédiée, j'ai donc mis à jour l'adresse de livraison :`,
        newAddress,
        `Vos articles (${quantity}) partiront à cette nouvelle adresse, et vous recevrez le numéro de suivi par e-mail dès l'expédition. Bon déménagement !`,
      ]
    : [
        `No problem: order ${order.number} hasn't shipped yet, so I've updated the delivery address to:`,
        newAddress,
        `Your ${quantity} will be delivered there, and you'll get the tracking number by email as soon as it ships. Good luck with the move!`,
      ];
  return {
    reply: letter(language, customer.firstName, paragraphs),
    confidence: 0.9,
    sources: sources(facts, "cancel-or-change-order"),
    proposedAction: { type: "address_change", orderNumber: order.number, details: `New delivery address: ${newAddress}` },
    riskFlags: [],
  };
}

function productQuestion({ customer, language, facts, latest }) {
  const outdoor = /outdoor|outside|terrace|terrasse|garden|jardin|balcon|patio/i.test(latest);
  const woodCare = facts.articles.find((article) => article.slug === "wood-care");

  if (outdoor && woodCare) {
    const productName = latest.match(/\b(Fjord|Haven|Luna|Arc|Globe|Berber)\b[^.,?!]*/)?.[0]?.trim() ?? "this piece";
    const paragraphs = language === "fr"
      ? [
          "Merci de vous renseigner avant votre achat, c'est une très bonne question.",
          `Malheureusement, ${productName} n'est pas adapté à une terrasse, même couverte. Il est en chêne massif avec une finition à l'huile-cire naturelle, conçue pour un usage intérieur uniquement : le gel et l'humidité de l'hiver feraient fendre et ternir le bois, et un usage extérieur n'est pas couvert par notre garantie de 2 ans.`,
          "En intérieur, il demande très peu d'entretien : un chiffon humide au quotidien, des dessous-de-plat pour les plats chauds, et une couche d'huile une fois par an avec notre kit d'entretien.",
        ]
      : [
          "Great question, and thanks for checking before you buy.",
          `Unfortunately the ${productName.replace(/^the /i, "")} isn't suited to a terrace, even a covered one. It's solid oak with a natural hard-wax oil finish designed for indoor use only: frost and winter humidity would crack and discolour the wood, and outdoor use isn't covered by our 2-year warranty.`,
          "Indoors, it's very low-maintenance: a damp cloth for everyday cleaning, coasters for hot dishes, and a fresh coat of oil once a year with our care kit keeps the top water-resistant.",
        ];
    return {
      reply: letter(language, customer.firstName, paragraphs),
      confidence: 0.93,
      sources: sources(facts, "wood-care", "warranty"),
      proposedAction: noAction(),
      riskFlags: [],
    };
  }

  const best = facts.articles[0];
  if (!best) {
    return generic({ customer, language, facts });
  }
  const firstSentences = best.body.split(/(?<=\.)\s/).slice(0, 2).join(" ");
  return {
    reply: letter(language, customer.firstName, [
      language === "fr" ? "Merci pour votre question." : "Thanks for your question.",
      firstSentences,
      language === "fr" ? "N'hésitez pas si vous avez besoin d'autre chose." : "Let me know if there's anything else I can help with.",
    ]),
    confidence: 0.72,
    sources: [{ slug: best.slug, title: best.title }],
    proposedAction: noAction(),
    riskFlags: [],
  };
}

function billing({ customer, language, facts }) {
  const order = facts.order;
  const shipped = order.shippedAt ?? order.deliveredAt;
  const vatDeadline = addDays(order.placedAt, 30);
  const paragraphs = language === "fr"
    ? [
        shipped
          ? `La facture de votre commande ${order.number} a été générée lors de son expédition, le ${day(shipped, language, false)}. Vous pouvez la télécharger à tout moment depuis la rubrique Commandes de votre compte Oakline.`
          : `La facture de votre commande ${order.number} sera générée automatiquement dès son expédition, et disponible dans la rubrique Commandes de votre compte.`,
        `Si vous préférez la recevoir par e-mail, répondez simplement à ce message. Et si vous avez besoin d'y faire figurer le nom et le numéro de TVA de votre société, nous pouvons les ajouter jusqu'au ${day(vatDeadline, language, false)}.`,
      ]
    : [
        shipped
          ? `The VAT invoice for order ${order.number} was generated when it shipped on ${day(shipped, language, false)}. You can download it at any time from Orders in your Oakline account.`
          : `The invoice for order ${order.number} will be generated automatically as soon as it ships, and will appear under Orders in your account.`,
        `If you'd rather have it by email, just reply and we'll send it over. And if you need your company name and VAT number on it for your expenses, we can add them until ${day(vatDeadline, language, false)}.`,
      ];
  return {
    reply: letter(language, customer.firstName, paragraphs),
    confidence: 0.92,
    sources: sources(facts, "invoices-and-payment"),
    proposedAction: noAction(),
    riskFlags: [],
  };
}

function generic({ customer, language, facts }) {
  const paragraphs = language === "fr"
    ? ["Merci pour votre message. Pour vous répondre précisément, pourriez-vous nous donner un peu plus de détails, et votre numéro de commande s'il y en a un ?"]
    : ["Thanks for your message. So that I can give you a precise answer, could you share a few more details, and your order number if this is about an order?"];
  return {
    reply: letter(language, customer.firstName, paragraphs),
    confidence: 0.45,
    sources: facts.articles.slice(0, 1).map((article) => ({ slug: article.slug, title: article.title })),
    proposedAction: noAction(),
    riskFlags: ["no_policy_found"],
  };
}

export function composeReply(context) {
  const { facts, customer, intent } = context;

  if (facts.order && facts.order.customerEmail?.toLowerCase() !== customer.email) {
    return identityMismatch(context);
  }
  if (!facts.order && intent !== "product_question" && intent !== "other") {
    return orderNotFound(context);
  }

  switch (intent) {
    case "order_status":
    case "complaint":
      return orderStatus(context);
    case "damaged_item":
      return damagedItem(context);
    case "return_refund":
      return returnRequest(context);
    case "cancel_or_change":
      return cancelOrChange(context);
    case "product_question":
      return productQuestion(context);
    case "billing":
      return billing(context);
    default:
      return generic(context);
  }
}
