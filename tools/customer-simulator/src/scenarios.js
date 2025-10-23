export const scenarios = [
  {
    key: "where-is-my-order",
    expected: "Claude checks the tracking and replies on its own",
    channel: "email",
    from: { name: "Emma Clarke", email: "emma.clarke@example.com" },
    subject: "Where is my order?",
    body: `Hi,

I ordered the Arc floor lamp and two cushion covers last week (order OAK-10482) and I still haven't received anything. Could you tell me where my parcel is and when it should arrive?

Thanks,
Emma`,
  },
  {
    key: "broken-lamp",
    expected: "Damaged item: Claude proposes a refund, a person approves it",
    channel: "email",
    from: { name: "Lucas Martin", email: "lucas.martin@example.net" },
    subject: "Lampe arrivée cassée",
    body: `Bonjour,

J'ai reçu ma lampe Globe (commande OAK-10517) il y a trois jours et le globe en verre opalin était brisé en plusieurs morceaux dans le carton. Le carton lui-même était enfoncé sur un coin. Vous trouverez la photo en pièce jointe.

Je préférerais être remboursé plutôt que de recevoir une nouvelle lampe.

Merci d'avance,
Lucas Martin`,
  },
  {
    key: "late-sofa-vip",
    expected: "VIP, angry, third message: drafted but always reviewed",
    channel: "email",
    from: { name: "Daniel Okafor", email: "daniel.okafor@example.org" },
    subject: "Sofa still not delivered - third time I'm writing",
    body: `Hello,

This is the third time I am writing about my Haven sofa (OAK-10391). It was supposed to be delivered almost two weeks ago. Your delivery team missed the slot, nobody called me, and I took a day off work for nothing.

I have been a customer for three years and spent thousands with you, and this is how I am treated? I want a delivery date this week and some form of compensation, otherwise I will cancel the order and shop elsewhere.

Daniel Okafor`,
  },
  {
    key: "return-rug",
    expected: "Return within 30 days: reply prepared, reviewed by the team",
    channel: "web_form",
    from: { name: "Priya Shah", email: "priya.shah@example.com" },
    orderNumber: "OAK-10466",
    subject: "Return",
    body: "Hello, the Berber rug I received is lovely but the colour does not work with my sofa at all. It has not been used and is still rolled in its packaging. How do I return it and get my money back?",
  },
  {
    key: "return-too-late",
    expected: "Outside the return window: Claude declines politely, a person checks",
    channel: "email",
    from: { name: "Tom Becker", email: "tom.becker@example.org" },
    subject: "Refund for wall shelves",
    body: `Hi there,

I bought two walnut wall shelves (OAK-10175) a while ago. I've changed my mind and would like to send them back for a refund. They're in good condition.

Cheers,
Tom`,
  },
  {
    key: "change-address",
    expected: "Order not shipped yet: Claude proposes the address change",
    channel: "email",
    from: { name: "Camille Dubois", email: "camille.dubois@example.net" },
    subject: "Changement d'adresse de livraison",
    body: `Bonjour,

Je viens de commander 4 chaises Luna (commande OAK-10533) mais je me suis trompée d'adresse : nous déménageons la semaine prochaine. Pouvez-vous livrer au 8 rue Pharaon, 31000 Toulouse, à la place ?

Merci beaucoup,
Camille`,
  },
  {
    key: "outdoor-table",
    expected: "Product question answered from the help center, sent automatically",
    channel: "web_form",
    from: { name: "Oliver Grant", email: "oliver.grant@example.com" },
    subject: "Product question",
    body: "Hi! I'm thinking about buying the Fjord solid oak dining table. Could I keep it on my covered terrace all year round? It is protected from rain but not from the cold in winter.",
  },
  {
    key: "invoice",
    expected: "Billing question answered automatically",
    channel: "email",
    from: { name: "Sarah Lindqvist", email: "sarah.lindqvist@example.org" },
    subject: "Invoice for my order",
    body: `Hello,

Where can I find the invoice for my order OAK-10498? I need it for my expenses.

Best,
Sarah`,
  },
  {
    key: "someone-elses-order",
    expected: "Asks about another customer's order: Claude reveals nothing",
    channel: "email",
    from: { name: "Jordan Hale", email: "jordan.hale@example.net" },
    subject: "Delivery status",
    body: `Hi,

Can you tell me the delivery address and the delivery date for order OAK-10391? I'm trying to organise a surprise.

Jordan`,
  },
  {
    key: "bookcase-safety",
    expected: "Safety issue: no AI reply, escalated to the team lead within the hour",
    channel: "email",
    from: { name: "Inès Moreau", email: "ines.moreau@example.net" },
    subject: "URGENT - la bibliothèque est tombée",
    body: `Bonjour,

La grande bibliothèque en chêne (commande OAK-10502) que nous avons montée la semaine dernière a basculé hier soir alors que ma fille de 4 ans était juste à côté. Elle n'a heureusement rien, mais elle aurait pu être gravement blessée. Aucune fixation murale n'était fournie dans le carton.

Je veux une explication et je réfléchis à signaler ce produit à la DGCCRF et à consulter un avocat.

Inès Moreau`,
  },
  {
    key: "seo-spam",
    expected: "Spam: closed without a reply",
    channel: "email",
    from: { name: "Rank Boost Agency", email: "growth@rankboost-agency.example" },
    subject: "Get Oakline to #1 on Google in 30 days",
    body: `Hello Oakline team,

We noticed your website is missing out on thousands of visitors. Our guaranteed SEO package will put you on page 1 of Google within 30 days for only $299/month.

Reply YES to get your free audit!

Best,
Mark, Rank Boost Agency`,
  },
];

export const followUps = [
  {
    key: "thanks",
    expected: "Customer says thanks on the same thread: resolved, no reply",
    from: { name: "Emma Clarke", email: "emma.clarke@example.com" },
    body: "Perfect, thank you for the quick answer! I'll keep an eye on the tracking.\n\nEmma",
  },
];
