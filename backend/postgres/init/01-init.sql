-- ==============================================================================
-- OUR PRIVATE SPACE — PostgreSQL Initialization (Hardened)
-- ==============================================================================
-- Synapse requires a UTF-8 database with C collation/ctype.
-- POSTGRES_INITDB_ARGS in docker-compose.yml ensures --encoding=UTF-8
-- --lc-collate=C --lc-ctype=C.

DO $$
DECLARE
  db_name text := current_database();
BEGIN
  EXECUTE format('REVOKE ALL ON DATABASE %I FROM PUBLIC', db_name);
  EXECUTE format('GRANT CONNECT, TEMPORARY ON DATABASE %I TO %I', db_name, current_user);
END $$;

REVOKE CREATE ON SCHEMA public FROM PUBLIC;
GRANT ALL ON SCHEMA public TO CURRENT_USER;
