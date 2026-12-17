import test from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID as u } from 'node:crypto'
import { crear, sembrar, rpc, como, ID, sql, MIG } from './entorno.mjs'
const db = await crear(); await sembrar(db)
const [ADMIN, VALPO, STGO, SUP, OTRA, NADIE, OTRO_V] = [1, 2, 3, 4, 5, 6, 7].map(ID)
const [CAFE, RESTO, RAMEN, AJENO] = [51, 52, 53, 54].map(ID)
const falla = (p, re) => assert.rejects(p, e => { assert.match(e.message, re); return true })
const dias = n => new Date(Date.now() + n * 864e5).toISOString()
const prospecto = (x = {}) => ({ nombre_comercial: 'Prospecto ' + u().slice(0, 8), region: 'Valparaíso', comuna: 'Quilpué', idem_key: u(), ...x })
const evidencia = (act, cli, sha = u(), m = ID(12)) => db.query(`insert into ven_evidencias(tenant_id,actividad_id,cliente_id,miembro_id,path,sha256,mime,bytes,metodo) select tenant_id,$1,$2,$3,$4,$4,'image/jpeg',1,'camara_app' from ven_clientes where id=$2`, [act, cli, m, sha])
const visitar = async (cli, extra = {}, tipo) => {
  const v = await rpc(db, VALPO, 'ven_visita_iniciar', { p: { cliente_id: cli, idem_key: u(), tipo } }); await evidencia(v.id, cli)
  return { id: v.id, ...(await rpc(db, VALPO, 'ven_visita_finalizar', { p: { actividad_id: v.id, resultado: 'interesado', observaciones: 'Visita de prueba', ...extra } })) }
}

test('acceso: sin membresía o sin sesión no se entra', async () => {
  await falla(rpc(db, NADIE, 'ven_yo'), /No tienes acceso/)
  await falla(rpc(db, null, 'ven_yo', {}, 'anon'), /permission denied/)
})
test('acceso: el navegador no puede leer tablas, vistas ni funciones internas', async () => {
  for (const t of ['ven_clientes', 'ven_ficha_v', 'ven_compras_v', 'ven_evidencias', 'ven_miembros', 'ven_alertas', 'core_tenant'])
    for (const r of ['authenticated', 'anon']) await falla(como(db, VALPO, `select * from ${t}`, [], r), /permission denied/)
  await falla(como(db, VALPO, `select ven__motor('${ID(90)}', null)`), /permission denied/)
  await falla(rpc(db, VALPO, 'ven_motor_diario'), /permission denied/)
})
test('zonas: V Región no ve Santiago ni al revés (ficha, búsqueda, pedido, agenda)', async () => {
  await falla(rpc(db, VALPO, 'ven_cliente', { p_id: RESTO }), /no encontrado/)
  await falla(rpc(db, STGO, 'ven_cliente', { p_id: CAFE }), /no encontrado/)
  const b = await rpc(db, VALPO, 'ven_buscar', { p_q: 'Ñuñoa' }); assert.equal(b.total_clientes, 0); assert.equal(b.clientes.length, 0)
  assert.equal((await rpc(db, VALPO, 'ven_buscar', { p_q: 'MAY-PRUEBA-62' })).pedidos.length, 0)
  await falla(rpc(db, VALPO, 'ven_pedido', { p_id: ID(62) }), /no encontrado/)
  assert.equal((await rpc(db, STGO, 'ven_buscar', { p_q: 'MAY-PRUEBA-62' })).pedidos.length, 1)
})
test('seguridad: ID ajeno e ID inexistente responden igual', async () => {
  const m = []; for (const id of [RESTO, AJENO, u()]) await rpc(db, VALPO, 'ven_cliente', { p_id: id }).catch(e => m.push(e.message))
  assert.equal(new Set(m).size, 1)
})
test('empresas: aislamiento total, incluso para administradores', async () => {
  for (const c of [CAFE, RESTO, RAMEN]) await falla(rpc(db, OTRA, 'ven_cliente', { p_id: c }), /no encontrado/)
  await falla(rpc(db, ADMIN, 'ven_cliente', { p_id: AJENO }), /no encontrado/)
  assert.equal((await rpc(db, ADMIN, 'ven_buscar', { p_q: '' })).clientes.some(c => c.id === AJENO), false)
  assert.equal((await rpc(db, OTRA, 'ven_catalogo')).some(p => p.sku.startsWith('T-')), false)
  await falla(rpc(db, OTRA, 'ven_admin_guardar', { p_que: 'miembro', p: { id: ID(12), rol: 'admin' } }), /no encontrada/)
  await falla(db.query(`update ven_clientes set vendedor_id='${ID(17)}' where id='${CAFE}'`), /foreign key/)
})
test('roles: supervisor ve su zona; vendedor no administra; nadie escala su rol', async () => {
  assert.equal((await rpc(db, SUP, 'ven_cliente', { p_id: CAFE })).id, CAFE); await falla(rpc(db, SUP, 'ven_cliente', { p_id: RESTO }), /no encontrado/)
  for (const f of [['ven_admin_datos'], ['ven_indicadores', { p_desde: '2026-01-01', p_hasta: '2026-12-31' }], ['ven_admin_guardar', { p_que: 'miembro', p: { id: ID(12), rol: 'admin' } }]]) await falla(rpc(db, VALPO, ...f), /rol no permite/)
  await falla(rpc(db, SUP, 'ven_admin_guardar', { p_que: 'config', p: {} }), /rol no permite/)
  assert.equal((await rpc(db, SUP, 'ven_admin_datos')).zonas.length, 1)
})
test('clientes: registro, categoría, idempotencia y territorio', async () => {
  const cat = (await rpc(db, VALPO, 'ven_yo')).categorias.find(c => c.nombre === 'Hoteles').id; const p = prospecto({ categoria_id: cat })
  const a = await rpc(db, VALPO, 'ven_cliente_guardar', { p }); const b = await rpc(db, VALPO, 'ven_cliente_guardar', { p }); assert.equal(a.id, b.id)
  const f = await rpc(db, VALPO, 'ven_cliente', { p_id: a.id }); assert.equal(f.categoria, 'Hoteles'); assert.equal(f.estado_admin, 'registro_incompleto'); assert.equal(f.oportunidad_ef, 'prospecto'); assert.equal(f.actividad, 'sin_compra')
  await falla(rpc(db, VALPO, 'ven_cliente_guardar', { p: prospecto({ region: 'Metropolitana de Santiago', comuna: 'Macul' }) }), /zona/)
  await falla(rpc(db, VALPO, 'ven_cliente_guardar', { p: prospecto({ rut: '76.086.428-1' }) }), /RUT/)
  const e = await rpc(db, VALPO, 'ven_cliente_guardar', { p: { id: a.id, nombre_comercial: 'Editado', region: 'Valparaíso', comuna: 'Quilpué', oportunidad: 'en_negociacion', vendedor_id: ID(13) } }); assert.ok(e.ok)
  const g = await rpc(db, VALPO, 'ven_cliente', { p_id: a.id }); assert.equal(g.categoria, 'Hoteles'); assert.equal(g.oportunidad, 'prospecto'); assert.equal(g.vendedor_id, ID(12))
})
test('RUT chileno', async () => {
  for (const [r, ok] of [['76.086.428-5', true], ['11.111.111-1', true], ['76.086.428-4', false], ['123', false], ['10.000.013-K', true]]) assert.equal((await db.query('select ven__rut_valido($1) r', [r])).rows[0].r, ok, r)
})
test('duplicados: bloquea sin revelar carteras ajenas; permite sucursal propia', async () => {
  const d = await rpc(db, VALPO, 'ven_cliente_guardar', { p: prospecto({ rut: '77.777.777-7' }) }); assert.deepEqual(d, { ok: false, duplicado: { motivo: 'rut', bloquea: true, visible: false, cliente_id: null, nombre: null } })
  const m = await rpc(db, VALPO, 'ven_cliente_guardar', { p: prospecto({ telefono: '9 1111 2222' }) }); assert.equal(m.duplicado.cliente_id, CAFE)
  const n = await rpc(db, VALPO, 'ven_cliente_guardar', { p: prospecto({ nombre_comercial: 'Cafe Demo Vina', comuna: 'Viña del Mar' }) }); assert.equal(n.duplicado.bloquea, false)
  const s = await rpc(db, VALPO, 'ven_cliente_guardar', { p: prospecto({ rut: '76.086.428-5', sucursal: 'Reñaca', matriz_id: CAFE }) }); assert.ok(s.ok)
  assert.equal((await db.query(`select count(*)::int n from ven_auditoria where accion='duplicado_detectado'`)).rows[0].n, 3)
})
test('buscador: acentos, errores de tipeo, teléfono, RUT y filtros combinados', async () => {
  const q = async (t, f = {}) => (await rpc(db, VALPO, 'ven_buscar', { p_q: t, p_filtros: f })).clientes.map(c => c.id)
  assert.ok((await q('vina del mar ramen')).includes(RAMEN)); assert.ok((await q('ramenn')).includes(RAMEN))
  assert.ok((await q('911112222')).includes(CAFE)); assert.ok((await q('76.086.428-5')).includes(CAFE)); assert.ok((await q('asiaticos')).includes(RAMEN))
  assert.deepEqual(await q('viña', { dias_sin_comprar: 10 }), [CAFE]); assert.ok((await rpc(db, VALPO, 'ven_buscar', { p_q: 'mechada' })).productos.length === 1)
})
test('actividad: cancelados no cuentan; >10 días alerta; prospecto nunca es perdido', async () => {
  const f = await rpc(db, VALPO, 'ven_cliente', { p_id: CAFE }); assert.equal(f.dias, 15); assert.equal(f.actividad, 'requiere_seguimiento'); assert.equal(f.n_pedidos, 1)
  const n = await rpc(db, VALPO, 'ven_notificaciones'); assert.ok(n.some(a => a.cliente_id === CAFE && a.tipo === 'sin_comprar')); assert.ok(n.some(a => a.cliente_id === RAMEN && a.tipo === 'pedido_despachado')); assert.ok(!n.some(a => a.cliente_id === RESTO))
  const viejo = await rpc(db, VALPO, 'ven_cliente_guardar', { p: prospecto() }); await db.query(`update ven_clientes set created_at=now()-interval '40 days' where id=$1`, [viejo.id])
  const t = (await rpc(db, VALPO, 'ven_notificaciones')).filter(a => a.cliente_id === viejo.id).map(a => a.tipo); assert.deepEqual(t, ['oportunidad_sin_actividad'])
})
test('umbral exacto: 10 días activo, 11 seguimiento, 21 riesgo, 31 inactivo, y frecuencia propia', async () => {
  for (const [d, e] of [[10, 'activo'], [11, 'requiere_seguimiento'], [20, 'requiere_seguimiento'], [21, 'en_riesgo'], [30, 'en_riesgo'], [31, 'inactivo']]) {
    await db.query(`update mayorista_pedidos set created_at=now()-make_interval(days=>$1) where id=$2`, [d, ID(61)]); assert.equal((await rpc(db, VALPO, 'ven_cliente', { p_id: CAFE })).actividad, e, `${d} días`) }
  await db.query(`update mayorista_pedidos set created_at=now()-interval '15 days' where id=$1`, [ID(61)]); await db.query(`update ven_clientes set frecuencia_dias=20 where id=$1`, [CAFE])
  assert.equal((await rpc(db, VALPO, 'ven_cliente', { p_id: CAFE })).actividad, 'activo'); await db.query(`update ven_clientes set frecuencia_dias=null where id=$1`, [CAFE])
})
test('recompra: ritmo por mediana, holgura, una sola compra, anulados y varias el mismo día', async () => {
  const c = ID(152), m = ID(153); await db.query(`insert into mayoristas(id,nombre,empresa,marca) values ('${m}','R','Ritmo Uno','Brotes Asiáticos')`)
  await db.query(`insert into ven_clientes(id,tenant_id,mayorista_id,nombre_comercial,region,comuna,zona_id,vendedor_id) select '${c}',tenant_id,'${m}','Ritmo Uno','Valparaíso',' quilpue ',zona_id,vendedor_id from ven_clientes where id='${CAFE}'`)
  const con = async (ds, estado = 'entregado') => { await db.query('delete from mayorista_pedidos where mayorista_id=$1', [m]); for (const d of ds) await db.query(`insert into mayorista_pedidos(mayorista_id,numero_pedido,estado,total,created_at) values ($1,$2,$3,1000,now()-make_interval(days=>$4))`, [m, u(), estado, d]); return rpc(db, VALPO, 'ven_cliente', { p_id: c }) }
  for (const [ds, r, n] of [[[], 'sin_compra', null], [[5], 'una_compra', null], [[5, 5], 'una_compra', null], [[2, 8, 16], 'semanal', 6], [[2, 12], 'semanal', 10], [[2, 13], 'quincenal', 11], [[2, 16, 30], 'quincenal', 14], [[2, 22], 'quincenal', 20], [[2, 23], 'mensual', 21],
    [[2, 32, 62], 'mensual', 30], [[2, 47], 'mensual', 45], [[2, 48], 'espaciada', 46], [[2, 9, 16, 60, 67], 'semanal', 7]]) { const f = await con(ds); assert.equal(f.recompra, r, ds.join()); assert.equal(f.ritmo_dias, n, ds.join()) }
  assert.equal((await con([2, 9], 'cancelado')).recompra, 'sin_compra')
  const f = await con([2, 9]); assert.equal(f.proxima_compra, (await db.query(`select (ven__fecha(now())+5)::text d`)).rows[0].d)
  // Alertas al ritmo propio: con 3 compras o más; antes, regla general 10/20/30
  const ritmo = (d, g, k) => Array.from({ length: k }, (_, i) => d + i * g)
  for (const [d, g, k, e] of [[10, 7, 4, 'activo'], [11, 7, 4, 'requiere_seguimiento'], [14, 7, 4, 'requiere_seguimiento'], [15, 7, 4, 'en_riesgo'], [21, 7, 4, 'en_riesgo'], [22, 7, 4, 'inactivo'], [17, 14, 3, 'activo'], [18, 14, 3, 'requiere_seguimiento'], [29, 14, 3, 'en_riesgo'], [43, 14, 3, 'inactivo'],
    [36, 30, 3, 'activo'], [37, 30, 3, 'requiere_seguimiento'], [61, 30, 3, 'en_riesgo'], [91, 30, 3, 'inactivo'], [10, 1, 5, 'activo'], [11, 1, 5, 'requiere_seguimiento'], [25, 30, 2, 'en_riesgo'], [36, 30, 2, 'inactivo']]) assert.equal((await con(ritmo(d, g, k))).actividad, e, `${d} días, cada ${g}, ${k} compras`)
  assert.equal((await con([2, 62, 69])).actividad, 'recuperado'); assert.equal((await con([2, 24, 31, 38])).actividad, 'activo', 'un ritmo corto no regala recuperados'); assert.equal((await con([2, 34, 64])).actividad, 'activo', 'el cliente mensual no es recuperado')
  await con(ritmo(12, 7, 4)); const al = (await rpc(db, VALPO, 'ven_notificaciones')).find(a => a.cliente_id === c && a.tipo === 'sin_comprar'); assert.match(al.detalle, /12 días sin comprar. Suele comprar cada 7 días/)
  const n = async a => (await rpc(db, VALPO, 'ven_buscar', { p_filtros: { actividad: a } })).total_clientes, pa = await rpc(db, VALPO, 'ven_panel'); assert.equal(await n('atrasado'), pa.sin_comprar); assert.equal(await n('por_perder'), pa.en_riesgo)
  await db.query('update ven_clientes set frecuencia_dias=20 where id=$1', [c]); assert.equal((await con(ritmo(12, 7, 4))).actividad, 'activo', 'el plazo anotado a mano manda')
  await con([]); await db.query('delete from ven_alertas where cliente_id=$1', [c]); await db.query('update ven_clientes set frecuencia_dias=null where id=$1', [c])
})
test('agrupar: cuenta por comuna, estado y recompra, cuadra con los filtros y no revela lo ajeno', async () => {
  const b = (quien, f) => rpc(db, quien, 'ven_buscar', { p_filtros: f, p_limite: 50 })
  for (const por of ['comuna', 'actividad', 'recompra']) {
    const r = await b(VALPO, { agrupar: por }); assert.equal(r.grupos.reduce((s, g) => s + g.n, 0), r.total_clientes, por)
    for (const g of r.grupos) { const x = await b(VALPO, { [por]: g.clave }); assert.equal(x.total_clientes, g.n, `${por} ${g.clave}`); assert.ok(x.clientes.every(c => por === 'comuna' || c[por] === g.clave)) }
  }
  const r = await b(VALPO, { agrupar: 'comuna' }); assert.ok(!JSON.stringify([r.grupos, r.comunas]).includes('uñoa')); assert.equal(r.grupos.filter(g => g.clave === 'quilpue').length, 1); assert.equal(r.comunas.filter(c => /quilpu/i.test(c)).length, 1)
  assert.deepEqual((await b(STGO, { agrupar: 'comuna' })).comunas, ['Ñuñoa']); assert.deepEqual((await b(OTRA, { agrupar: 'comuna' })).grupos.map(g => g.n), [1])
  assert.equal((await b(VALPO, { agrupar: 'comuna', actividad: 'sin_compra' })).grupos.every(g => g.n > 0), true); assert.deepEqual((await b(VALPO, { agrupar: 'neto' })).grupos, []); assert.deepEqual((await b(VALPO, {})).grupos, [])
})
test('alertas: sin duplicar, se cierran solas, se gestionan con resultado', async () => {
  await rpc(db, null, 'ven_motor_diario', {}, 'service_role'); await rpc(db, null, 'ven_motor_diario', {}, 'service_role')
  assert.equal((await db.query(`select count(*)::int n from ven_alertas where cliente_id=$1 and tipo='sin_comprar' and estado='abierta'`, [CAFE])).rows[0].n, 1)
  const a = (await rpc(db, VALPO, 'ven_notificaciones')).find(x => x.cliente_id === CAFE && x.tipo === 'sin_comprar')
  await falla(rpc(db, STGO, 'ven_alerta_gestionar', { p_id: a.id, p_accion: 'resuelta', p_resultado: 'x ajeno' }), /no encontrad/); await falla(rpc(db, VALPO, 'ven_alerta_gestionar', { p_id: a.id, p_accion: 'resuelta' }), /resultado/)
  await rpc(db, VALPO, 'ven_alerta_gestionar', { p_id: a.id, p_accion: 'posponer', p_hasta: dias(1) }); assert.ok(!(await rpc(db, VALPO, 'ven_notificaciones')).some(x => x.id === a.id))
  await db.query(`insert into mayorista_pedidos(id,mayorista_id,estado,neto,total) values ($1,$2,'pagado',1000,1190)`, [ID(66), ID(41)]); await rpc(db, VALPO, 'ven_notificaciones')
  assert.equal((await db.query('select estado from ven_alertas where id=$1', [a.id])).rows[0].estado, 'cerrada_auto'); await db.query('delete from mayorista_pedidos where id=$1', [ID(66)])
})
test('agenda: programar, conflicto, ver en Central, mover, cancelar con motivo', async () => {
  const k = u(), p = { cliente_id: CAFE, tipo: 'fidelizacion', fecha: dias(2), idem_key: k }; const a = await rpc(db, VALPO, 'ven_actividad_programar', { p }); assert.equal((await rpc(db, VALPO, 'ven_actividad_programar', { p })).id, a.id)
  assert.equal((await rpc(db, VALPO, 'ven_actividad_programar', { p: { ...p, cliente_id: RAMEN, idem_key: u() } })).conflictos, 1)
  const r = { p_desde: dias(0).slice(0, 10), p_hasta: dias(5).slice(0, 10) }; for (const q of [VALPO, SUP, ADMIN]) assert.ok((await rpc(db, q, 'ven_agenda', r)).some(x => x.id === a.id)); for (const q of [STGO, OTRA]) assert.ok(!(await rpc(db, q, 'ven_agenda', r)).some(x => x.id === a.id))
  await rpc(db, VALPO, 'ven_actividad_mover', { p_id: a.id, p_accion: 'reprogramar', p_fecha: dias(3) }); await falla(rpc(db, VALPO, 'ven_actividad_mover', { p_id: a.id, p_accion: 'cancelar' }), /motivo/); await falla(rpc(db, STGO, 'ven_actividad_mover', { p_id: a.id, p_accion: 'cancelar', p_motivo: 'ataque' }), /no encontrada/)
  await rpc(db, VALPO, 'ven_actividad_mover', { p_id: a.id, p_accion: 'cancelar', p_motivo: 'Cliente de viaje' }); await falla(rpc(db, VALPO, 'ven_actividad_programar', { p: { ...p, fecha: dias(-1), idem_key: u() } }), /futura/)
})
test('visita: sin foto no se finaliza; con foto sí; reintentos no duplican', async () => {
  const c = (await rpc(db, VALPO, 'ven_cliente_guardar', { p: prospecto() })).id, k = u(); const v = await rpc(db, VALPO, 'ven_visita_iniciar', { p: { cliente_id: c, idem_key: k, lat: -33, lng: -71 } })
  assert.equal((await rpc(db, VALPO, 'ven_visita_iniciar', { p: { cliente_id: c, idem_key: k } })).id, v.id); const f = { actividad_id: v.id, resultado: 'interesado', observaciones: 'Buen interés' }
  await falla(rpc(db, VALPO, 'ven_visita_finalizar', { p: f }), /fotografía/); await falla(rpc(db, VALPO, 'ven_actividad_mover', { p_id: v.id, p_accion: 'cancelar', p_motivo: 'trampa' }), /programada/)
  await falla(como(db, VALPO, `insert into ven_evidencias default values`), /permission denied/); await evidencia(v.id, c, 'sha-unica')
  await falla(rpc(db, VALPO, 'ven_visita_finalizar', { p: { ...f, resultado: null } }), /resultado/); await falla(rpc(db, VALPO, 'ven_visita_finalizar', { p: { ...f, observaciones: '' } }), /observación/)
  const r = await rpc(db, VALPO, 'ven_visita_finalizar', { p: f }); assert.equal(r.siguiente.tipo, 'visita_2'); assert.equal(r.siguiente.automatica, true); assert.ok((await rpc(db, VALPO, 'ven_visita_finalizar', { p: f })).repetida)
  assert.equal((await db.query('select count(*)::int n from ven_actividades where cliente_id=$1', [c])).rows[0].n, 2)
  const otra = await rpc(db, VALPO, 'ven_visita_iniciar', { p: { cliente_id: CAFE, idem_key: u() } }); await falla(rpc(db, VALPO, 'ven_evidencia_puede', { p_actividad: otra.id, p_sha: 'sha-unica' }), /otra visita/); await falla(rpc(db, STGO, 'ven_evidencia_puede', { p_actividad: otra.id, p_sha: 'z' }), /no encontrada/)
  const e = (await rpc(db, VALPO, 'ven_cliente', { p_id: c })).actividades.find(x => x.id === v.id).evidencia_id; assert.ok(await rpc(db, SUP, 'ven_evidencia', { p_id: e })); for (const q of [STGO, OTRA]) await falla(rpc(db, q, 'ven_evidencia', { p_id: e }), /no encontrad/)
})
test('protocolo 1ª→2ª→3ª: nunca descarta solo; descartar exige justificación; se reactiva', async () => {
  const c = (await rpc(db, VALPO, 'ven_cliente_guardar', { p: prospecto() })).id; const limpiar = () => db.query(`update ven_actividades set estado='cancelada', motivo_cancelacion='prueba' where cliente_id=$1 and estado='programada'`, [c])
  assert.equal((await visitar(c, { resultado: 'pide_volver' })).siguiente.tipo, 'visita_2'); await limpiar(); assert.equal((await visitar(c, { resultado: 'pide_volver' })).siguiente.tipo, 'visita_3'); await limpiar()
  assert.equal((await visitar(c, { resultado: 'no_interesado' })).siguiente.tipo, 'seguimiento'); assert.notEqual((await rpc(db, VALPO, 'ven_cliente', { p_id: c })).oportunidad, 'descartada')
  await falla(rpc(db, VALPO, 'ven_oportunidad', { p_id: c, p_estado: 'descartada', p_motivo: 'precio' }), /justificación/); await rpc(db, VALPO, 'ven_oportunidad', { p_id: c, p_estado: 'descartada', p_motivo: 'precio', p_detalle: 'Compra más barato' })
  assert.equal((await rpc(db, VALPO, 'ven_cliente', { p_id: c })).proxima, null); await rpc(db, VALPO, 'ven_oportunidad', { p_id: c, p_estado: 'contactado' }); assert.equal((await rpc(db, VALPO, 'ven_cliente', { p_id: c })).motivo_perdida, null)
})
test('aprobación: usa access_requests y se enlaza solo cuando la Central crea el cliente', async () => {
  const c = (await rpc(db, VALPO, 'ven_cliente_guardar', { p: prospecto() })).id; await falla(rpc(db, VALPO, 'ven_cliente_enviar_aprobacion', { p_id: c, p_consentimiento: true }), /Faltan datos/)
  const cat = (await rpc(db, VALPO, 'ven_yo')).categorias[0].id; await rpc(db, VALPO, 'ven_cliente_guardar', { p: { id: c, nombre_comercial: 'Listo', region: 'Valparaíso', comuna: 'Quilpué', rut: '10.000.013-K', razon_social: 'Listo SpA', contacto_nombre: 'Eva', telefono: '+56987654321', email: 'Eva@prueba.local', direccion: 'Calle 9', categoria_id: cat } })
  await falla(rpc(db, VALPO, 'ven_cliente_enviar_aprobacion', { p_id: c, p_consentimiento: false }), /autorizar/); const r = await rpc(db, VALPO, 'ven_cliente_enviar_aprobacion', { p_id: c, p_consentimiento: true }); await falla(rpc(db, VALPO, 'ven_cliente_enviar_aprobacion', { p_id: c, p_consentimiento: true }), /ya fue/)
  const s = (await db.query('select * from access_requests where numero=$1', [r.numero])).rows[0]; assert.ok(s.origen.toLowerCase().includes('brotes')); assert.equal((await rpc(db, VALPO, 'ven_cliente', { p_id: c })).estado_admin, 'pendiente_aprobacion')
  await db.query(`insert into mayoristas(id,nombre,empresa,rut,marca) values ($1,'Eva','Listo SpA',$2,'Brotes Asiáticos')`, [ID(45), s.rut]); await db.query(`update access_requests set estado='cuenta_creada', mayorista_id=$1 where id=$2`, [ID(45), s.id])
  assert.equal((await rpc(db, VALPO, 'ven_cliente', { p_id: c })).estado_admin, 'aprobado'); await db.query('update mayoristas set activo=false where id=$1', [ID(45)]); assert.equal((await rpc(db, VALPO, 'ven_cliente', { p_id: c })).estado_admin, 'suspendido')
})
test('catálogo: real, sin costos, sin insumos, con descuento del cliente', async () => {
  const c = await rpc(db, VALPO, 'ven_catalogo', { p_cliente: CAFE }); assert.equal(c.length, 3); assert.ok(!/costo|margen/.test(JSON.stringify(c))); const b = c.find(x => x.sku === 'T-BAO'); assert.equal(b.precio, 10800); assert.equal(b.comprado, true); assert.equal(c.find(x => x.sku === 'T-GYO').disponibilidad, 'sin_stock')
})
test('cotización: precio del servidor; descuento extra requiere aprobación', async () => {
  const p = { cliente_id: CAFE, items: [{ producto_id: ID(31), cantidad: 10, precio_lista: 1 }], idem_key: u() }; const q = await rpc(db, VALPO, 'ven_cotizar', { p }); assert.equal(q.neto, 108000); assert.equal(q.estado, 'enviada'); assert.equal((await rpc(db, VALPO, 'ven_cotizar', { p })).id, q.id)
  const d = await rpc(db, VALPO, 'ven_cotizar', { p: { ...p, descuento_extra_pct: 20, idem_key: u() } }); assert.equal(d.estado, 'pendiente_aprobacion'); await falla(rpc(db, VALPO, 'ven_cotizacion_estado', { p_id: d.id, p_estado: 'enviada' }), /rol no permite/); await rpc(db, SUP, 'ven_cotizacion_estado', { p_id: d.id, p_estado: 'enviada' })
  for (const i of [[{ producto_id: ID(34), cantidad: 1 }], [{ producto_id: ID(31), cantidad: -5 }], [{ producto_id: ID(31), cantidad: 1.5 }], []]) await falla(rpc(db, VALPO, 'ven_cotizar', { p: { ...p, items: i, idem_key: u() } }), /.+/)
})
test('pedido: precio de servidor, cliente aprobado y propio, sin doble envío', async () => {
  const p = { cliente_id: CAFE, items: [{ producto_id: ID(31), cantidad: 10, precio_lista: 1 }], idem_key: u() }; const r = await rpc(db, VALPO, 'ven_pedido_preparar', { p }); assert.equal(r.items[0].precio_lista, 12000); await falla(rpc(db, VALPO, 'ven_pedido_preparar', { p }), /procesando/); await falla(rpc(db, STGO, 'ven_pedido_preparar', { p: { ...p, idem_key: u() } }), /no encontrado/)
  const n = (await rpc(db, VALPO, 'ven_cliente_guardar', { p: prospecto() })).id; await falla(rpc(db, VALPO, 'ven_pedido_preparar', { p: { ...p, cliente_id: n, idem_key: u() } }), /aprobado/)
})
test('despacho: el cambio de la Central aparece en el portal', async () => {
  const e = async () => (await rpc(db, VALPO, 'ven_pedido', { p_id: ID(63) })).estado; assert.equal(await e(), 'en_ruta'); await db.query(`update mayorista_pedidos set estado_entrega='incidencia', estado_updated_at=now() where id=$1`, [ID(63)]); assert.equal(await e(), 'incidencia')
  const n = await rpc(db, VALPO, 'ven_notificaciones'); assert.ok(n.some(a => a.tipo === 'pedido_incidencia')); assert.ok(!n.some(a => a.tipo === 'pedido_despachado'))
})
test('reemplazo temporal: acceso con vigencia y reasignación con motivo', async () => {
  await rpc(db, ADMIN, 'ven_admin_guardar', { p_que: 'excepcion', p: { cliente_id: RAMEN, miembro_id: ID(13), hasta: dias(5).slice(0, 10), motivo: 'Vacaciones' } }); assert.equal((await rpc(db, STGO, 'ven_cliente', { p_id: RAMEN })).id, RAMEN)
  await db.query(`update ven_asignaciones set desde=current_date-10, hasta=current_date-3`); await falla(rpc(db, STGO, 'ven_cliente', { p_id: RAMEN }), /no encontrado/)
  await falla(rpc(db, ADMIN, 'ven_admin_guardar', { p_que: 'reasignar', p: { id: RAMEN, vendedor_id: ID(13), motivo: 'prueba' } }), /zona/)
})
test('indicadores: cuadran con los pedidos y excluyen cancelados', async () => {
  const r = { p_desde: dias(-60).slice(0, 10), p_hasta: dias(1).slice(0, 10) }; const i = await rpc(db, ADMIN, 'ven_indicadores', r)
  assert.equal(i.ventas, 120000 + 200000 + 150000); assert.equal(i.pedidos, 3); assert.equal(i.convertidos, 3); assert.equal((await rpc(db, SUP, 'ven_indicadores', r)).ventas, 270000); assert.ok(i.visitas_validadas >= 4)
  const p = await rpc(db, VALPO, 'ven_panel'); assert.ok(p.prioridades.length > 0); assert.equal(p.metas[0].objetivo, 20); assert.ok(p.metas[0].avance >= 4)
})
test('administración: cada operación funciona y queda auditada', async () => {
  const g = (q, p) => rpc(db, ADMIN, 'ven_admin_guardar', { p_que: q, p }); const z = await g('zona', { nombre: 'Costa', regiones: ['Valparaíso'], comunas: ['Viña del Mar', 'Concón'] }); await g('miembro', { id: ID(12), zonas: [ID(21), z.id] })
  const c = await g('categoria', { nombre: 'Food trucks', productos: [ID(31)] }); await g('categoria', { id: c.id, activo: false }); await g('config', { plazo_visita_2: 4 }); await falla(g('config', { dias_riesgo: 5 }), /check/); await g('meta', { miembro_id: ID(12), periodo: '2026-12-01', tipo: 'ventas', objetivo: 1000000 })
  await db.query(`insert into mayoristas(id,nombre,marca) values ($1,'Suelto','Brotes Asiáticos')`, [ID(46)]); assert.ok((await rpc(db, ADMIN, 'ven_admin_datos')).sin_ficha.some(x => x.id === ID(46))); await g('incorporar', { mayorista_id: ID(46), region: 'Valparaíso', comuna: 'Quilpué', vendedor_id: ID(12) }); await falla(g('incorporar', { mayorista_id: ID(44), region: 'Valparaíso', comuna: 'Quilpué', vendedor_id: ID(12) }), /no está disponible/)
  assert.ok((await db.query(`select count(*)::int n from ven_auditoria where accion like 'admin_%'`)).rows[0].n >= 7)
})
test('rendimiento: búsqueda con 5.000 clientes y 20.000 pedidos', async () => {
  await db.exec(`insert into mayoristas(nombre,empresa,marca,rut) select 'C'||g,'Empresa carga '||g,'Brotes Asiáticos','CARGA'||g from generate_series(1,5000) g;
    insert into ven_clientes(tenant_id,mayorista_id,nombre_comercial,region,comuna,zona_id,vendedor_id) select (select tenant_id from ven_zonas where id='${ID(21)}'), id, empresa,'Valparaíso','Quilpué','${ID(21)}', case when random()<0.05 then '${ID(12)}'::uuid end from mayoristas where rut like 'CARGA%';
    insert into mayorista_pedidos(mayorista_id,numero_pedido,estado,neto,total,created_at) select id,'CG-'||id||'-'||g,'pagado',1000,1190,now()-make_interval(days=>(random()*60)::int) from mayoristas, generate_series(1,4) g where rut like 'CARGA%';
    create index if not exists idx_mayorista_pedidos_mid on mayorista_pedidos(mayorista_id); analyze;`)
  for (const [n, q] of [['vendedor', VALPO], ['admin', ADMIN]]) { const t = performance.now(); await rpc(db, q, 'ven_buscar', { p_q: 'carga 49' }); console.log(`# búsqueda ${n}: ${Math.round(performance.now() - t)} ms`); const s = performance.now(); await rpc(db, q, 'ven_panel'); console.log(`# panel ${n}: ${Math.round(performance.now() - s)} ms`) }
})
test('reversa: elimina lo del portal y deja intacta la Central', async () => {
  const antes = (await db.query('select count(*)::int n from mayorista_pedidos')).rows[0].n; await db.exec(sql(`${MIG}9999_rollback.sql`))
  assert.equal((await db.query(`select count(*)::int n from pg_class where relname like 'ven\\_%'`)).rows[0].n, 0); assert.equal((await db.query(`select count(*)::int n from pg_proc where proname like 'ven\\_%'`)).rows[0].n, 0); assert.equal((await db.query('select count(*)::int n from mayorista_pedidos')).rows[0].n, antes)
})
