-- Permet à plusieurs utilisateurs activés sur le même navigateur/téléphone (ex. Super Admin + Propriétaire)
-- de conserver chacun leur abonnement Push sans écrasement mutuel.
DROP INDEX IF EXISTS "push_subscriptions_endpoint_key";
CREATE UNIQUE INDEX IF NOT EXISTS "push_subscriptions_user_id_endpoint_key" ON "push_subscriptions"("user_id", "endpoint");
