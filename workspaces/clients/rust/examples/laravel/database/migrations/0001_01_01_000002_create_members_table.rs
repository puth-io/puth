use laravel::db::AnyTransaction;

pub async fn migrate(tx: &mut AnyTransaction<'_>) -> laravel::Result<()> {
    tx.schema()
        .create("members", |table| {
            table.id();
            table.string("name");
            table.string("email").unique();
            table.integer("age");
            table.timestamps();
        })
        .await
}
