// Runs in every db-test worker before modules load: point the app at the test database.
process.env.DATABASE_URL = process.env.TEST_DATABASE_URL;
process.env.REGISTRATION_ENABLED = 'true';
