"""Checks that every model table and column exists in PostgreSQL.
Run from the backend folder:  python -m app.check_models"""
from sqlalchemy import inspect

import app.models  # noqa: F401  (importing registers the tables)
from app.database import Base, engine


def main() -> None:
    insp = inspect(engine)
    db_tables = set(insp.get_table_names())
    problems = 0
    for table in Base.metadata.sorted_tables:
        if table.name not in db_tables:
            print(f"MISSING  {table.name}: not in the database")
            problems += 1
            continue
        db_cols = {c["name"] for c in insp.get_columns(table.name)}
        model_cols = {c.name for c in table.columns}
        if db_cols == model_cols:
            print(f"OK       {table.name}")
        else:
            print(f"DIFF     {table.name}: only in model {sorted(model_cols - db_cols)}, "
                  f"only in database {sorted(db_cols - model_cols)}")
            problems += 1
    for name in sorted(db_tables - set(Base.metadata.tables)):
        print(f"EXTRA    {name}: in the database but no model")
        problems += 1
    print("\nAll 19 tables match." if problems == 0 else f"\n{problems} problem(s) found.")


if __name__ == "__main__":
    main()