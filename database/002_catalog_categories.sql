-- Catégories initiales du marketplace. Peut être rejoué sans créer de doublons.
BEGIN;

WITH seed(slug, category_kind, display_order, name_fr, name_en) AS (
  VALUES
    ('mode-accessoires', 'product', 10, 'Mode et accessoires', 'Fashion and accessories'),
    ('telephones-electronique', 'product', 20, 'Téléphones et électronique', 'Phones and electronics'),
    ('maison-cuisine', 'product', 30, 'Maison et cuisine', 'Home and kitchen'),
    ('alimentation', 'product', 40, 'Alimentation', 'Food and groceries'),
    ('beaute-soins', 'product', 50, 'Beauté et soins', 'Beauty and personal care'),
    ('sport-loisirs', 'product', 60, 'Sport et loisirs', 'Sports and leisure'),
    ('livres-fournitures', 'product', 70, 'Livres et fournitures', 'Books and supplies'),
    ('vehicules-pieces', 'product', 80, 'Véhicules et pièces', 'Vehicles and parts'),
    ('transport-livraison', 'service', 110, 'Transport et livraison', 'Transport and delivery'),
    ('reparation-entretien', 'service', 120, 'Réparation et entretien', 'Repair and maintenance'),
    ('maison-travaux', 'service', 130, 'Maison et travaux', 'Home and construction'),
    ('education-formation', 'service', 140, 'Éducation et formation', 'Education and training'),
    ('informatique-numerique', 'service', 150, 'Informatique et numérique', 'IT and digital'),
    ('evenements-photo', 'service', 160, 'Événements et photographie', 'Events and photography'),
    ('beaute-bien-etre', 'service', 170, 'Beauté et bien-être', 'Beauty and wellness')
), categories AS (
  INSERT INTO categories (category_kind, slug, display_order, is_active)
  SELECT category_kind, slug, display_order, true FROM seed
  ON CONFLICT (slug) DO UPDATE
    SET category_kind = EXCLUDED.category_kind,
        display_order = EXCLUDED.display_order,
        is_active = true
  RETURNING id, slug
)
INSERT INTO category_translations (category_id, language_code, name)
SELECT categories.id, language.language_code,
       CASE language.language_code WHEN 'fr' THEN seed.name_fr ELSE seed.name_en END
FROM categories
JOIN seed USING (slug)
CROSS JOIN (VALUES ('fr'), ('en')) AS language(language_code)
ON CONFLICT (category_id, language_code) DO UPDATE SET name = EXCLUDED.name;

COMMIT;
