-- Demo data: the same products, categories, codes and reviews as the MySQL seed.
INSERT INTO categories (name, name_en, sort_order) VALUES
  ('بيجامات','Pajamas',1),
  ('قمصان نوم','Nightgowns',2),
  ('أرواب','Robes',3),
  ('هوم وير','Loungewear',4)
ON CONFLICT(name) DO UPDATE SET name_en = excluded.name_en, sort_order = excluded.sort_order;

INSERT INTO products (id,name,name_en,category,price,sale_pct,size,stock,img) VALUES
  (1,'بيجامة قطن سادة','Plain cotton pajamas','بيجامات',450,0,'S-XL',12,'img/p1.jpg'),
  (2,'بيجامة ستان','Satin pajamas','بيجامات',620,20,'S-XL',3,'img/p2.jpg'),
  (3,'روب استحمام ناعم','Soft bath robe','أرواب',700,0,'M-XXL',8,'img/p3.jpg'),
  (4,'قميص نوم قطن','Cotton nightgown','قمصان نوم',380,0,'S-XL',0,'img/p4.jpg'),
  (5,'طقم هوم وير صوف','Wool loungewear set','هوم وير',550,15,'S-XL',10,'img/p5.jpg'),
  (6,'روب خفيف','Light robe','أرواب',480,0,'Free size',2,'img/p6.jpg'),
  (7,'قميص نوم دانتيل','Lace nightgown','قمصان نوم',520,25,'S-XL',9,'img/p7.jpg'),
  (8,'طقم هوم وير شورت','Shorts loungewear set','هوم وير',410,0,'S-XL',15,'img/p8.jpg')
ON CONFLICT(id) DO UPDATE SET name = excluded.name;

INSERT INTO discount_codes (code,pct,active) VALUES ('SARAH10',10,1),('WINTER20',20,0)
ON CONFLICT(code) DO NOTHING;

INSERT INTO reviews (name,stars,text,shown) VALUES
  ('منى',5,'الخامة ناعمة جدا ودافية',1),
  ('هبة',4,'المقاس مظبوط والتوصيل سريع',1),
  ('نورا',3,'الشكل حلو بس اللون أفتح من الصورة',0);

INSERT INTO settings (k,v) VALUES
  ('store','{"store_name":"Sarah New Fashion","store_name_ar":"سارة نيو فاشون","announcement_bar_text":"الشحن مجاني للطلبات فوق ١٠٠٠ ج.م","announcement_bar_text_en":"Free shipping on orders over EGP 1000","default_language":"ar","announcement_on":1,"free_shipping_line_on":1,"whatsapp_number":"201011491837","instapay_number":"","instagram_url":"","facebook_url":"","tiktok_url":"","flat_shipping_fee":50,"free_shipping_threshold":1000}'),
  ('countdown','{"on":true,"end":"","ar":"","en":""}')
ON CONFLICT(k) DO UPDATE SET v = excluded.v;
