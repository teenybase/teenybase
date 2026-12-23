# File Upload Gallery

Upload images with metadata, serve them back, and auto-clean storage on delete.

### Config

```typescript
{
    name: 'images',
    autoSetUid: true,
    r2Base: 'gallery',           // R2 bucket prefix for this table
    autoDeleteR2Files: true,     // delete files from R2 when record is deleted
    fields: [
        ...baseFields,
        { name: 'owner_id', type: 'relation', sqlType: 'text', notNull: true,
          foreignKey: { table: 'users', column: 'id', onDelete: 'CASCADE' } },
        { name: 'title', type: 'text', sqlType: 'text', notNull: true },
        { name: 'file', type: 'file', sqlType: 'text', notNull: true },
        { name: 'thumb', type: 'file', sqlType: 'text' },
        { name: 'caption', type: 'text', sqlType: 'text' },
    ],
    triggers: [createdTrigger, updatedTrigger],
    indexes: [{ fields: 'owner_id' }],
    extensions: [{
        name: 'rules',
        listRule: 'true',
        viewRule: 'true',
        createRule: 'auth.uid != null & owner_id == auth.uid',
        updateRule: 'auth.uid == owner_id',
        deleteRule: 'auth.uid == owner_id',
    } as TableRulesExtensionData],
}
```

### Upload a file

Files are uploaded via multipart/form-data. Send the file as `@filePayload` and the record as `@jsonPayload`, where `@filePayload.0` puts the first file into a field. The Worker needs an R2 bucket: see [File uploads](/guides/file-uploads).

```bash
curl -X POST http://localhost:8787/api/v1/table/images/insert \
  -H 'Authorization: Bearer <token>' \
  -F '@jsonPayload={"values":{"owner_id":"USER_ID","title":"Sunset","file":"@filePayload.0"}}' \
  -F '@filePayload=@/path/to/sunset.jpg'
```

The field then holds the name the file is stored under: the cleaned file name with a random part, like `sunset_3f9c….jpg`.

### Download a file

```
GET http://localhost:8787/api/v1/files/<table>/<record_id>/<value of the file field>
```

Example:
```
http://localhost:8787/api/v1/files/images/abc123/sunset_3f9c….jpg
```

This route checks no rules: anyone who has the link can open the file.

### Delete (auto-cleans R2)

```bash
curl -X POST http://localhost:8787/api/v1/table/images/delete \
  -H 'Authorization: Bearer <token>' \
  -H 'Content-Type: application/json' \
  -d '{"where": "id = \"abc123\""}'
```

With `autoDeleteR2Files: true`, the actual file in R2 is deleted when the record is deleted. No orphaned files.
