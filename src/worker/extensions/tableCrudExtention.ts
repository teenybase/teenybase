import {TableExtension} from '../tableExtension'
import {z} from 'zod'
import {
    $Table,
    parseJsonFields,
} from '../$Table'
import {JsepContext} from '../../sql/parse/jsep'
import {HTTPException} from 'hono/http-exception'
import {
	tableDeleteSchema,
	tableEditSchema,
	tableInsertSchema,
	tableSelectSchema,
	tableUpdateSchema,
	tableViewSchema
} from '../../types/zod/sqlSchemas';

interface TableCrudExtensionData {
    name: 'crud'
}
const tableCrudExtensionDataSchema = z.object({})

export class TableCrudExtension extends TableExtension<TableCrudExtensionData> {
    static readonly name = 'crud'

    /**
     * The table's `parseJson` fields, parsed in a CRUD response (rows, `{items}` from list, or one row from view/edit).
     * Done here and not in the query layer, so the auth extension, rules and app code always read the stored text.
     */
    private _parsedJson<T>(res: T): T {
        const fields = this.table.jsonParseFields
        if(!fields.length || !res) return res
        if(Array.isArray(res)) parseJsonFields(res, fields)
        else if(Array.isArray((res as any).items)) parseJsonFields((res as any).items, fields)
        else if(typeof res === 'object') parseJsonFields([res], fields)
        return res
    }

    constructor(data: TableCrudExtensionData, table: $Table, jc: JsepContext) {
        super(data, table, jc)
        if (data.name !== TableCrudExtension.name) throw new HTTPException(500, {message: 'Invalid Configuration'})

        const recordResponse = (schema?: z.ZodType)=>({
            '200': {
                description: 'Success',
                content: {'application/json': {
                    schema: schema ?? this.table.zodSchema.or(z.record(z.string(), z.unknown())),
                }},
            },
        })
        this.routes.push({
            handler: async(body: any, p?: any)=>this._parsedJson(await this.table.select(body)??[]),
            path: '/select',
            method: 'get',
            zod: ()=>({
                description: 'Select records',
                request: {query: tableSelectSchema},
                responses: recordResponse(),
            }),
        })
        this.routes.push({
            handler: async(body: any, p?: any)=>this._parsedJson(await this.table.select(body)??[]),
            path: '/select',
            method: 'post',
            zod: ()=>({
                description: 'Select records',
                request: {body: {
                    required: true,
                    content: {'application/json': {schema: tableSelectSchema}},
                }},
                responses: recordResponse(),
            }),
        })
        this.routes.push({
            handler: async(body: any, p?: any)=>this._parsedJson(await this.table.select(body, !tableSelectSchema.shape.skipTotal.parse(body?.skipTotal))??[]),
            path: '/list',
            method: 'get',
            zod: ()=>({
                description: 'Select records with total count',
                request: {query: tableSelectSchema},
                responses: recordResponse(z.object({
                    items: z.array(this.table.zodSchema.or(z.record(z.string(), z.unknown()))),
                    total: z.number().min(0).or(z.literal(-1)),
                })),
            }),
        })
        this.routes.push({
            handler: async(body: any, p?: any)=>this._parsedJson(await this.table.select(body, !tableSelectSchema.shape.skipTotal.parse(body?.skipTotal))??[]),
            path: '/list',
            method: 'post',
            zod: ()=>({
                description: 'Select records with total count',
                request: {body: {
                    required: true,
                    content: {'application/json': {schema: tableSelectSchema}},
                }},
                responses: recordResponse(z.object({
                    items: z.array(this.table.zodSchema.or(z.record(z.string(), z.unknown()))),
                    total: z.number().min(0).or(z.literal(-1)),
                })),
            }),
        })
        this.routes.push({
            handler: async(body: any, p?: any)=>this._parsedJson(await this.table.update(body)??[]),
            path: '/update',
            method: 'post',
            zod: ()=>({
                description: 'Update records',
                request: {body: {
                    required: true,
                    content: {'application/json': {schema: tableUpdateSchema}},
                }},
                responses: recordResponse(),
            }),
        })
        this.routes.push({
            handler: async(body: any, p?: any)=>this._parsedJson(await this.table.insert(body)??[]),
            path: '/insert',
            method: 'post',
            zod: ()=>({
                description: 'Insert records',
                request: {body: {
                    required: true,
                    content: {'application/json': {schema: tableInsertSchema}},
                }},
                responses: recordResponse(),
            }),
        })
        this.routes.push({
            handler: async(body: any, p?: any)=>this._parsedJson(await this.table.delete(body)??[]),
            path: '/delete',
            method: 'post',
            zod: ()=>({
                description: 'Delete records',
                request: {body: {
                    required: true,
                    content: {'application/json': {schema: tableDeleteSchema}},
                }},
                responses: recordResponse(),
            }),
        })
        if(this.table.fieldsUsage.record_uid) {
            this.routes.push({
                handler: async (body: any, p?: any) => this._parsedJson(await this.table.view(body, z.string().min(1).max(255).parse(p.id)) ?? undefined),
                path: '/view/:id',
                method: 'get',
                zod: () => ({
                    description: 'View record',
                    request: {params: z.object({id: z.string().min(1).max(255)}), query: tableViewSchema},
                    responses: recordResponse(),
                }),
            })
            this.routes.push({
                handler: async (body: any, p?: any) => {
                    const returningParam = this.table.$db.c.req.query('returning');
                    return this._parsedJson(await this.table.edit({
                        setValues: body,
                        // todo add to schema and docs that it will return uid by default if not specified
                        returning: returningParam || this.table.mapping.uid || '*',
                        or: tableEditSchema.shape.or.parse(this.table.$db.c.req.query('or')),
                    }, z.string().min(1).max(255).parse(p.id)));
                },
                path: '/edit/:id',
                method: 'post',
                zod: () => ({
                    description: 'Edit record',
                    request: {
                        params: z.object({id: z.string().min(1).max(255)}),
                        body: {
                            required: true,
                            content: {'application/json': {schema: this.table.zodSchema.or(z.record(z.string(), z.unknown()))}},
                        },
                        query: tableEditSchema,
                    },
                    responses: recordResponse(),
                }),
            })
        }

    }
}
