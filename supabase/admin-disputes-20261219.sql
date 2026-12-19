-- The admin's dispute queue.
--
-- A dispute (public.disputes, supabase/orders-stage1-20261219.sql) is written
-- when one side of an agreed deal says it did not happen as agreed. Until now
-- the reason lived in a table only the two parties and an admin could read, and
-- the admin's «كل الأوردرات» list showed the order as one row with a chip and
-- no reason at all.
--
-- This file adds the one function that list needs: every OPEN dispute, with the
-- sentence that was written, who wrote it, the listing, and both people. The
-- admin's decision stays where it already was — transition_order() on the order
-- (disputed → completed or cancelled, admin only).
--
-- Safe to run twice: create or replace, wrapped in a transaction.
-- Requires supabase/orders-stage1-20261219.sql (the tables and is_admin()).

begin;

create or replace function public.admin_disputes()
returns json
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if not public.is_admin() then
    raise exception 'الصفحة دي للإدارة بس' using errcode = '42501';
  end if;

  return coalesce((
    select json_agg(row_to_json(q) order by q.created_at desc)
      from (
        select
          d.id,
          d.order_id,
          d.reason,
          d.details,
          d.status,
          d.created_at,
          opener.name                      as opened_by_name,
          o.status                         as order_status,
          o.deal                           as order_deal,
          o.amount                         as order_amount,
          o.currency                       as order_currency,
          o.product_id,
          p.title                          as product_title,
          coalesce(p.image, p.image_key)   as product_image,
          b.name                           as buyer_name,
          s.name                           as seller_name
        from public.disputes d
        join public.orders   o      on o.id = d.order_id
        left join public.products p on p.id = o.product_id
        left join public.profiles b on b.id = o.buyer_id
        left join public.profiles s on s.id = o.seller_id
        left join public.profiles opener on opener.id = d.opened_by
        where d.status = 'open'
      ) q
  ), '[]'::json);
end $$;

-- Callable from the browser; the is_admin() check inside is what protects it.
revoke all on function public.admin_disputes() from public, anon;
grant execute on function public.admin_disputes() to authenticated;

commit;

-- What you should see afterwards:
--   select json_array_length(public.admin_disputes());   -- 0, or how many are open
