PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS institutions (
  id TEXT PRIMARY KEY,
  external_id TEXT UNIQUE,
  name TEXT NOT NULL,
  primary_color TEXT,
  image_url TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS pluggy_items (
  id TEXT PRIMARY KEY,
  external_id TEXT NOT NULL UNIQUE,
  institution_id TEXT REFERENCES institutions(id),
  connector_id TEXT,
  display_name TEXT,
  status TEXT NOT NULL DEFAULT 'PENDING',
  error_code TEXT,
  error_message TEXT,
  last_synced_at TEXT,
  last_seen_at TEXT,
  archived_at TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS financial_accounts (
  id TEXT PRIMARY KEY,
  external_id TEXT NOT NULL UNIQUE,
  item_id TEXT NOT NULL REFERENCES pluggy_items(id),
  institution_id TEXT REFERENCES institutions(id),
  type TEXT NOT NULL CHECK(type IN ('BANK','CREDIT')),
  subtype TEXT,
  name TEXT NOT NULL,
  marketing_name TEXT,
  currency_code TEXT NOT NULL DEFAULT 'BRL',
  balance_cents INTEGER NOT NULL DEFAULT 0,
  closing_balance_cents INTEGER,
  automatically_invested_balance_cents INTEGER,
  credit_limit_cents INTEGER,
  available_credit_limit_cents INTEGER,
  due_date TEXT,
  close_date TEXT,
  brand TEXT,
  status TEXT,
  masked_number TEXT,
  raw_metadata TEXT,
  archived_at TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS categories (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  slug TEXT NOT NULL UNIQUE,
  color TEXT NOT NULL DEFAULT '#64748b',
  icon TEXT NOT NULL DEFAULT 'circle',
  parent_id TEXT REFERENCES categories(id),
  is_essential INTEGER NOT NULL DEFAULT 0,
  archived_at TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS payment_methods (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL UNIQUE,
  archived_at TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS category_rules (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  category_id TEXT NOT NULL REFERENCES categories(id),
  priority INTEGER NOT NULL DEFAULT 100,
  enabled INTEGER NOT NULL DEFAULT 1,
  matcher_json TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS transactions (
  id TEXT PRIMARY KEY,
  external_id TEXT UNIQUE,
  account_id TEXT NOT NULL REFERENCES financial_accounts(id),
  category_id TEXT REFERENCES categories(id),
  manual_category_id TEXT REFERENCES categories(id),
  provider_id TEXT,
  provider_code TEXT,
  date TEXT NOT NULL,
  description TEXT NOT NULL,
  description_raw TEXT,
  amount_cents INTEGER NOT NULL,
  raw_amount_cents INTEGER,
  currency_code TEXT NOT NULL DEFAULT 'BRL',
  type TEXT,
  status TEXT NOT NULL DEFAULT 'POSTED',
  operation_type TEXT,
  operation_info TEXT,
  notes TEXT,
  payment_data TEXT,
  credit_card_metadata TEXT,
  bill_external_id TEXT,
  classification TEXT NOT NULL DEFAULT 'REGULAR',
  reconciliation_status TEXT NOT NULL DEFAULT 'NONE',
  fingerprint TEXT NOT NULL,
  source TEXT NOT NULL DEFAULT 'PLUGGY',
  external_created_at TEXT,
  external_updated_at TEXT,
  deleted_at TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(account_id, provider_id)
);

CREATE TABLE IF NOT EXISTS credit_card_bills (
  id TEXT PRIMARY KEY,
  external_id TEXT NOT NULL UNIQUE,
  account_id TEXT NOT NULL REFERENCES financial_accounts(id),
  due_date TEXT NOT NULL,
  closing_date TEXT,
  total_amount_cents INTEGER NOT NULL DEFAULT 0,
  minimum_payment_cents INTEGER,
  allows_installments INTEGER NOT NULL DEFAULT 0,
  status TEXT,
  raw_metadata TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS payables (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  category_id TEXT REFERENCES categories(id),
  payment_method_id TEXT REFERENCES payment_methods(id),
  due_date TEXT NOT NULL,
  amount_cents INTEGER NOT NULL CHECK(amount_cents >= 0),
  paid_amount_cents INTEGER NOT NULL DEFAULT 0 CHECK(paid_amount_cents >= 0),
  status TEXT NOT NULL DEFAULT 'PENDING' CHECK(status IN ('PENDING','PARTIAL','PAID','CANCELED')),
  payment_date TEXT,
  notes TEXT,
  is_fixed INTEGER NOT NULL DEFAULT 0,
  recurring_payable_id TEXT,
  bill_id TEXT REFERENCES credit_card_bills(id),
  transaction_id TEXT REFERENCES transactions(id),
  source TEXT NOT NULL DEFAULT 'MANUAL',
  source_ref TEXT,
  archived_at TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS recurring_payables (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  category_id TEXT REFERENCES categories(id),
  payment_method_id TEXT REFERENCES payment_methods(id),
  expected_amount_cents INTEGER NOT NULL,
  due_day INTEGER NOT NULL CHECK(due_day BETWEEN 1 AND 31),
  frequency TEXT NOT NULL DEFAULT 'MONTHLY' CHECK(frequency='MONTHLY'),
  notes TEXT,
  active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS budgets (
  id TEXT PRIMARY KEY,
  month TEXT NOT NULL,
  category_id TEXT REFERENCES categories(id),
  amount_cents INTEGER NOT NULL CHECK(amount_cents >= 0),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(month, category_id)
);

CREATE TABLE IF NOT EXISTS manual_entries (
  id TEXT PRIMARY KEY,
  transaction_id TEXT NOT NULL UNIQUE REFERENCES transactions(id),
  payment_method_id TEXT REFERENCES payment_methods(id),
  is_fixed INTEGER NOT NULL DEFAULT 0,
  notes TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS sync_runs (
  id TEXT PRIMARY KEY,
  item_id TEXT REFERENCES pluggy_items(id),
  started_at TEXT NOT NULL,
  finished_at TEXT,
  status TEXT NOT NULL,
  accounts_processed INTEGER NOT NULL DEFAULT 0,
  transactions_created INTEGER NOT NULL DEFAULT 0,
  transactions_updated INTEGER NOT NULL DEFAULT 0,
  bills_processed INTEGER NOT NULL DEFAULT 0,
  errors_json TEXT NOT NULL DEFAULT '[]'
);

CREATE TABLE IF NOT EXISTS webhook_events (
  event_id TEXT PRIMARY KEY,
  event_type TEXT NOT NULL,
  item_external_id TEXT,
  received_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  processed_at TEXT,
  status TEXT NOT NULL DEFAULT 'RECEIVED',
  payload TEXT NOT NULL,
  error_message TEXT
);

CREATE TABLE IF NOT EXISTS reconciliation_links (
  id TEXT PRIMARY KEY,
  left_type TEXT NOT NULL,
  left_id TEXT NOT NULL,
  right_type TEXT NOT NULL,
  right_id TEXT NOT NULL,
  kind TEXT NOT NULL,
  confidence REAL NOT NULL DEFAULT 1,
  status TEXT NOT NULL DEFAULT 'CONFIRMED',
  reason TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(left_type, left_id, right_type, right_id, kind)
);

CREATE TABLE IF NOT EXISTS recommendations_cache (
  id TEXT PRIMARY KEY,
  rule_key TEXT NOT NULL,
  month TEXT NOT NULL,
  priority TEXT NOT NULL,
  payload TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS review_items (
  id TEXT PRIMARY KEY,
  type TEXT NOT NULL,
  entity_type TEXT NOT NULL,
  entity_id TEXT NOT NULL,
  title TEXT NOT NULL,
  details TEXT,
  status TEXT NOT NULL DEFAULT 'OPEN',
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  resolved_at TEXT
);

CREATE TABLE IF NOT EXISTS activity_log (
  id TEXT PRIMARY KEY,
  action TEXT NOT NULL,
  entity_type TEXT NOT NULL,
  entity_id TEXT NOT NULL,
  before_json TEXT,
  after_json TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS login_attempts (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  ip_hash TEXT NOT NULL,
  attempted_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  success INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS import_runs (
  id TEXT PRIMARY KEY,
  filename TEXT NOT NULL,
  checksum TEXT NOT NULL UNIQUE,
  imported_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  counts_json TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_items_external ON pluggy_items(external_id);
CREATE INDEX IF NOT EXISTS idx_accounts_item ON financial_accounts(item_id);
CREATE INDEX IF NOT EXISTS idx_accounts_institution ON financial_accounts(institution_id);
CREATE INDEX IF NOT EXISTS idx_transactions_account_date ON transactions(account_id, date DESC);
CREATE INDEX IF NOT EXISTS idx_transactions_category_date ON transactions(category_id, date DESC);
CREATE INDEX IF NOT EXISTS idx_transactions_external ON transactions(external_id);
CREATE INDEX IF NOT EXISTS idx_transactions_provider ON transactions(provider_id);
CREATE INDEX IF NOT EXISTS idx_transactions_status ON transactions(status);
CREATE INDEX IF NOT EXISTS idx_payables_due ON payables(due_date, status);
CREATE INDEX IF NOT EXISTS idx_bills_account_due ON credit_card_bills(account_id, due_date DESC);
CREATE INDEX IF NOT EXISTS idx_sync_item ON sync_runs(item_id, started_at DESC);

PRAGMA user_version = 1;
