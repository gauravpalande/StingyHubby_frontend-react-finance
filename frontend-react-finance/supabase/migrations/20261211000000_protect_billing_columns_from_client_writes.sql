begin;

-- Row-level security protects which user row can be changed, but it does not
-- protect billing fields on that user's own row. Only trusted server-side
-- service_role operations (such as the signed Stripe webhook) may change them.
create or replace function public.prevent_client_billing_field_changes()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
  if coalesce(auth.role(), '') <> 'service_role' then
    if tg_op = 'INSERT' and (
      new.paid_user is true
      or new.stripe_customer_id is not null
      or new.stripe_subscription_id is not null
      or new.stripe_price_id is not null
      or new.stripe_status is not null
      or new.current_period_end is not null
    ) then
      raise exception 'Billing fields can only be set by trusted server operations'
        using errcode = '42501';
    end if;

    if tg_op = 'UPDATE' and (
      new.paid_user is distinct from old.paid_user
      or new.stripe_customer_id is distinct from old.stripe_customer_id
      or new.stripe_subscription_id is distinct from old.stripe_subscription_id
      or new.stripe_price_id is distinct from old.stripe_price_id
      or new.stripe_status is distinct from old.stripe_status
      or new.current_period_end is distinct from old.current_period_end
    ) then
      raise exception 'Billing fields can only be changed by trusted server operations'
        using errcode = '42501';
    end if;
  end if;

  return new;
end;
$$;

revoke all on function public.prevent_client_billing_field_changes()
  from public, anon, authenticated;
grant execute on function public.prevent_client_billing_field_changes()
  to service_role;

drop trigger if exists prevent_client_billing_field_changes_trigger on public.users;
create trigger prevent_client_billing_field_changes_trigger
before insert or update on public.users
for each row execute function public.prevent_client_billing_field_changes();

commit;
