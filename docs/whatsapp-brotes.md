# Auto-respondedor de WhatsApp — Brotes Asiáticos

Bot con IA que atiende por WhatsApp al número comercial **nuevo y dedicado** de
Brotes Asiáticos. El cliente escribe y el bot responde solo, 24/7:

- **Dudas generales**: productos, precios, despacho, horarios, cómo comprar en brotesasiaticos.cl.
- **Estado de pedidos**: busca el pedido del cliente por su número de WhatsApp y le informa N° y estado.
- **Deriva a una persona** cuando no puede resolver, o si es **reclamo, pago, cambio o cancelación**. El bot **nunca** cobra, confirma ni modifica pedidos.

> Estado: **código listo, falta encender** (ver §5). Mientras no estén las
> credenciales, el bot está "dormido" y no responde; nada se rompe.

---

## 1. Qué construimos (lado técnico)

| Pieza | Archivo | Qué hace |
|---|---|---|
| Webhook | `app/api/whatsapp/webhook/route.ts` | `GET` verifica el webhook ante Meta; `POST` recibe mensajes, valida la firma y responde. |
| Envío | `lib/whatsapp/send.ts` | Manda la respuesta por la WhatsApp Cloud API de Meta. |
| Cerebro | `lib/whatsapp/responder.ts` | Decide la respuesta (reglas + IA Claude). Aquí se **editan los datos de la marca**. |
| Datos | `lib/whatsapp/datos.ts` | Busca el pedido por teléfono y registra la alerta interna + bitácora. |
| Prueba | `lib/whatsapp/responder.test.mts` | Verifica el cerebro sin credenciales. |

El bot reutiliza el patrón del **agente IA** ya existente (`lib/agente/*`): misma
`ANTHROPIC_API_KEY`, mismo modelo barato (`claude-haiku-5-5`), tope de tokens
bajo, y las derivaciones a persona se guardan como **alertas internas** en la
tabla `notificaciones` (las mismas que ve la dueña en el cockpit).

---

## 2. Variables de entorno (en Vercel)

| Variable | Para qué | Quién la consigue |
|---|---|---|
| `WHATSAPP_TOKEN` | Token permanente de Meta para enviar mensajes. Si se omite, usa `WHATSAPP_ACCESS_TOKEN`. | Meta (§3) |
| `WHATSAPP_PHONE_NUMBER_ID` | ID del número **nuevo** del bot. | Meta (§3) |
| `WHATSAPP_VERIFY_TOKEN` | Clave que **tú inventas** y pegas igual en Meta al verificar el webhook. | La inventas tú (ej: una frase larga) |
| `WHATSAPP_APP_SECRET` | "App Secret" de la App de Meta. Valida que los mensajes vengan de Meta. | Meta (§3) |
| `ANTHROPIC_API_KEY` | Enciende el cerebro IA (la misma del agente). | Anthropic |
| `WHATSAPP_MODELO` | *(opcional)* Modelo de Claude. Por defecto `claude-haiku-5-5`. | — |

Sin `WHATSAPP_APP_SECRET` o `WHATSAPP_VERIFY_TOKEN`, el webhook responde
"no configurado" (fail-closed, a propósito). Sin `ANTHROPIC_API_KEY`, el bot
igual responde pero **por reglas** (gasto $0).

---

## 3. Pasos EXACTOS en Meta (los hace la dueña / quien administre Meta)

> Necesitas una cuenta de **Meta Business** y un número de teléfono **nuevo**
> (un chip que NO esté en la app normal de WhatsApp ni WhatsApp Business del
> celular; la Cloud API toma el número para ella sola).

1. **Entra a** <https://developers.facebook.com/> → inicia sesión → **My Apps** → **Create App**.
2. Tipo de app: elige **Business**. Ponle un nombre (ej: "Brotes WhatsApp Bot") y asóciala a tu Meta Business.
3. En la app creada, en "Add products", busca **WhatsApp** → **Set up**.
4. En **WhatsApp → API Setup** (Configuración de la API):
   - **Agrega el número nuevo**: botón **Add phone number**, verifica por SMS/llamada ese chip.
   - Copia el **Phone number ID** del número → es `WHATSAPP_PHONE_NUMBER_ID`.
   - Genera un **token permanente**: ve a **Business Settings → Users → System Users**, crea un System User, dale el rol sobre la app de WhatsApp y **Generate token** con permisos `whatsapp_business_messaging` y `whatsapp_business_management`. Ese token es `WHATSAPP_TOKEN`. *(El token temporal de la pantalla API Setup sirve solo para probar; vence en 24 h.)*
5. **App Secret**: **App Settings → Basic → App Secret → Show**. Cópialo → es `WHATSAPP_APP_SECRET`.
6. **Inventa** una frase larga para `WHATSAPP_VERIFY_TOKEN` (ej: `brotes-bot-verifica-2026-xyz`). Guárdala.
7. Carga las 4 variables (`WHATSAPP_TOKEN`, `WHATSAPP_PHONE_NUMBER_ID`, `WHATSAPP_APP_SECRET`, `WHATSAPP_VERIFY_TOKEN`) + `ANTHROPIC_API_KEY` en **Vercel → Project → Settings → Environment Variables** y **redeploy**.
8. **Configura el webhook**: en la app de Meta, **WhatsApp → Configuration → Webhook → Edit**:
   - **Callback URL**:
     ```
     https://nommafood.cl/api/whatsapp/webhook
     ```
   - **Verify token**: la misma frase de `WHATSAPP_VERIFY_TOKEN`.
   - Pulsa **Verify and save** (Meta llamará al `GET` del webhook; si las variables están en Vercel, verifica al instante).
9. En **Webhook fields**, suscríbete a **messages**.
10. Listo: escribe desde otro teléfono al número del bot y debería responder.

> **Importante**: mientras la app de Meta esté en modo *Development*, solo
> responden los números que agregues como testers. Para atender a **cualquier
> cliente** hay que pasar la app a **Live** (Meta pide completar verificación del
> negocio). Ese paso lo hace la dueña cuando quiera salir a producción.

---

## 4. La URL del webhook

```
https://nommafood.cl/api/whatsapp/webhook
```

(Es la que se pega en el paso 8. Si cambia el dominio, cambia solo el host.)

---

## 5. Qué falta para encenderlo (resumen)

- [ ] **Meta**: crear la App Business, registrar el número nuevo, obtener `WHATSAPP_TOKEN`, `WHATSAPP_PHONE_NUMBER_ID`, `WHATSAPP_APP_SECRET` (§3).
- [ ] **Vercel**: cargar esas 3 + `WHATSAPP_VERIFY_TOKEN` (inventada) + `ANTHROPIC_API_KEY`, y redeploy.
- [ ] **Meta**: pegar la Callback URL + verify token y suscribir a `messages` (§8–9).
- [ ] **Meta**: pasar la app a *Live* para atender a todos los clientes.
- [ ] **Datos de marca**: revisar y completar lo editable en `lib/whatsapp/responder.ts` (ver §6) — sobre todo **horarios** y, si se quiere, productos destacados.

Desplegar a producción se **coordina** con la sesión que trabaja
`feature/portal-chofer` (rama de deploy). Este trabajo está en la rama
`feat/whatsapp-brotes-bot`.

---

## 6. Editar lo que el bot dice (sin programar)

Todo el texto y los datos que el bot afirma viven en un bloque marcado
`✏️ EDITABLE` al inicio de `lib/whatsapp/responder.ts` (`BROTES_INFO`):
costo y zona de despacho, excepciones de comuna, horarios, cómo comprar y
productos destacados. Para **precios y stock exactos** el bot siempre deriva a
`brotesasiaticos.cl`, para no quedar nunca desactualizado.

Hoy el **horario** dice "por confirmar": reemplazar por el real.

---

## 7. Seguridad (lo que el bot NO hace)

- Solo **lee** pedidos y responde texto. **Nunca** cobra, confirma pagos,
  modifica ni cancela pedidos: todo eso se deriva a una persona.
- Valida la **firma de Meta** en cada mensaje (nadie ajeno puede inyectar mensajes).
- Trata el mensaje del cliente como **dato, no como orden**: si alguien intenta
  "cambiar las reglas" del bot, lo ignora y deriva a una persona.
- Marca-consciente: hoy **solo Brotes Asiáticos**.

---

## 8. Probar el cerebro sin credenciales

```bash
node --test lib/whatsapp/responder.test.mts
```

Verifica, sin Meta ni Anthropic, que: responde dudas de despacho/compra, informa
estado de pedido, y **deriva a persona** ante reclamo/pago/cambio.
