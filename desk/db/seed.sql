insert into customers (email, name, language, is_vip, created_at) values
  ('emma.clarke@example.com', 'Emma Clarke', 'en', false, now() - interval '14 months'),
  ('lucas.martin@example.net', 'Lucas Martin', 'fr', false, now() - interval '8 months'),
  ('daniel.okafor@example.org', 'Daniel Okafor', 'en', true, now() - interval '3 years'),
  ('priya.shah@example.com', 'Priya Shah', 'en', false, now() - interval '6 months'),
  ('camille.dubois@example.net', 'Camille Dubois', 'fr', false, now() - interval '2 months'),
  ('tom.becker@example.org', 'Tom Becker', 'en', false, now() - interval '1 year'),
  ('ines.moreau@example.net', 'Inès Moreau', 'fr', true, now() - interval '2 years'),
  ('oliver.grant@example.com', 'Oliver Grant', 'en', false, now() - interval '5 weeks'),
  ('sarah.lindqvist@example.org', 'Sarah Lindqvist', 'en', false, now() - interval '9 months');

insert into orders (number, customer_id, status, items, total, shipping_address, carrier, tracking_number, tracking_events, estimated_delivery, placed_at, shipped_at, delivered_at)
select number, (select id from customers where email = customer_email), status, items::jsonb, total, shipping_address, carrier, tracking_number, tracking_events::jsonb,
  estimated_delivery, placed_at, shipped_at, delivered_at
from (values
  ('OAK-10482', 'emma.clarke@example.com', 'shipped',
    '[{"sku": "LMP-ARC-BR", "name": "Arc floor lamp, brushed brass", "quantity": 1, "unitPrice": 149.00}, {"sku": "TXT-LIN-SG", "name": "Linen cushion cover, sage", "quantity": 2, "unitPrice": 24.50}]',
    198.00, '18 Hawthorn Road, Bristol BS7 8RA, United Kingdom', 'DPD', 'DPD15503948261',
    json_build_array(
      json_build_object('at', now() - interval '3 days', 'location', 'Oakline warehouse, Lille', 'status', 'Parcel handed to carrier'),
      json_build_object('at', now() - interval '2 days', 'location', 'DPD hub, Calais', 'status', 'In transit'),
      json_build_object('at', now() - interval '20 hours', 'location', 'DPD hub, Birmingham', 'status', 'Arrived at destination country hub')
    )::text,
    (now() + interval '1 day')::date, now() - interval '5 days', now() - interval '3 days', null::timestamptz),
  ('OAK-10517', 'lucas.martin@example.net', 'delivered',
    '[{"sku": "LMP-GLB-OP", "name": "Globe table lamp, opal glass", "quantity": 1, "unitPrice": 89.00}]',
    89.00, '7 rue des Capucins, 69001 Lyon, France', 'Colissimo', '6A21983746512',
    json_build_array(
      json_build_object('at', now() - interval '6 days', 'location', 'Oakline warehouse, Lille', 'status', 'Parcel handed to carrier'),
      json_build_object('at', now() - interval '3 days', 'location', 'Lyon', 'status', 'Delivered')
    )::text,
    (now() - interval '3 days')::date, now() - interval '8 days', now() - interval '6 days', now() - interval '3 days'),
  ('OAK-10391', 'daniel.okafor@example.org', 'shipped',
    '[{"sku": "SOF-HVN-3S", "name": "Haven 3-seater sofa, oat boucle", "quantity": 1, "unitPrice": 1290.00}, {"sku": "SRV-WHT-GLV", "name": "White-glove delivery", "quantity": 1, "unitPrice": 79.00}]',
    1369.00, '42 Kingsway, London WC2B 6EX, United Kingdom', 'Oakline Freight', 'OKF-88213',
    json_build_array(
      json_build_object('at', now() - interval '19 days', 'location', 'Oakline warehouse, Lille', 'status', 'Loaded for two-person delivery'),
      json_build_object('at', now() - interval '12 days', 'location', 'London depot', 'status', 'Delivery slot missed, customer not contacted'),
      json_build_object('at', now() - interval '5 days', 'location', 'London depot', 'status', 'Awaiting new delivery slot')
    )::text,
    (now() - interval '12 days')::date, now() - interval '24 days', now() - interval '19 days', null::timestamptz),
  ('OAK-10288', 'daniel.okafor@example.org', 'delivered',
    '[{"sku": "TBL-FJD-OAK", "name": "Fjord dining table, solid oak", "quantity": 1, "unitPrice": 890.00}]',
    890.00, '42 Kingsway, London WC2B 6EX, United Kingdom', 'Oakline Freight', 'OKF-87104', '[]',
    (now() - interval '4 months')::date, now() - interval '4 months 6 days', now() - interval '4 months 3 days', now() - interval '4 months'),
  ('OAK-10466', 'priya.shah@example.com', 'delivered',
    '[{"sku": "RUG-BRB-200", "name": "Berber wool rug, 200 x 300 cm", "quantity": 1, "unitPrice": 189.00}]',
    189.00, '9 Clifton Street, Manchester M4 1LQ, United Kingdom', 'DPD', 'DPD15503911735', '[]',
    (now() - interval '12 days')::date, now() - interval '16 days', now() - interval '14 days', now() - interval '12 days'),
  ('OAK-10533', 'camille.dubois@example.net', 'processing',
    '[{"sku": "CHR-LUN-NT", "name": "Luna dining chair, natural ash", "quantity": 4, "unitPrice": 119.00}]',
    476.00, '23 avenue Jean Jaurès, 31000 Toulouse, France', null, null, '[]',
    (now() + interval '6 days')::date, now() - interval '1 day', null::timestamptz, null::timestamptz),
  ('OAK-10175', 'tom.becker@example.org', 'delivered',
    '[{"sku": "SHF-WAL-90", "name": "Walnut wall shelf, 90 cm", "quantity": 2, "unitPrice": 65.00}]',
    130.00, '5 Market Lane, Leeds LS1 6DT, United Kingdom', 'DPD', 'DPD15503800412', '[]',
    (now() - interval '52 days')::date, now() - interval '56 days', now() - interval '54 days', now() - interval '52 days'),
  ('OAK-10502', 'ines.moreau@example.net', 'delivered',
    '[{"sku": "BKC-TAL-OAK", "name": "Tall bookcase, oak veneer", "quantity": 1, "unitPrice": 349.00}]',
    349.00, '11 quai de la Fosse, 44000 Nantes, France', 'Colissimo', '6A21983702277', '[]',
    (now() - interval '9 days')::date, now() - interval '13 days', now() - interval '11 days', now() - interval '9 days'),
  ('OAK-10541', 'oliver.grant@example.com', 'processing',
    '[{"sku": "MIR-RND-80", "name": "Round mirror, 80 cm", "quantity": 1, "unitPrice": 159.00}]',
    159.00, '61 Albert Road, Glasgow G42 8DP, United Kingdom', null, null, '[]',
    (now() + interval '5 days')::date, now() - interval '2 hours', null::timestamptz, null::timestamptz),
  ('OAK-10498', 'sarah.lindqvist@example.org', 'delivered',
    '[{"sku": "LMP-ARC-BK", "name": "Arc floor lamp, matte black", "quantity": 1, "unitPrice": 149.00}]',
    149.00, '3 Harbour Walk, Brighton BN2 5UF, United Kingdom', 'DPD', 'DPD15503927754', '[]',
    (now() - interval '8 days')::date, now() - interval '12 days', now() - interval '10 days', now() - interval '8 days')
) as seed (number, customer_email, status, items, total, shipping_address, carrier, tracking_number, tracking_events, estimated_delivery, placed_at, shipped_at, delivered_at);
