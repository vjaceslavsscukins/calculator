-- Покраска тыльной стороны эмалевых фасадов отдельной позицией (МК «Павлин» 2026: 3 000 ₽/м²).
-- Только для уже заполненного прайса: пустая база получает группу из data/catalog.json.
do $$
begin
  if exists (select 1 from catalog_groups) and not exists (select 1 from catalog_groups where id = 'g45') then
    insert into catalog_groups (id, category, name, unit, rule, sheet_area, source, sort)
    values ('g45', 'Фасады', 'Эмаль: покраска тыльной стороны', 'м²', 'unit', null, 'МК «Павлин», прайс 2026',
            (select coalesce(max(sort) + 1, 0) from catalog_groups));
    insert into catalog_items (id, group_id, name, price, sort)
    values ('g45-1', 'g45', 'Покраска тыльной стороны', 3000, 0);
  end if;
end $$;
