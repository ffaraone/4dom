# Gestionar cuentas

Los administradores ven un enlace **Administración** en la barra superior. Abre la lista de
cuentas.

![La administración](../screenshots/es/08-backoffice.png)

## Roles

| Rol                                 | Puede                                                                                         |
| ----------------------------------- | --------------------------------------------------------------------------------------------- |
| **usuario**                         | crear partidas, compartirlas y publicarlas (consulta [Compartir una partida](../sharing/share.md)) |
| **administrador**                   | todo lo que puede un usuario, y además ver **todas** las partidas y vídeos (en solo lectura), [moderar](#moderacion) y ayudar con las cuentas |
| **propietario** (administrador inicial) | todo lo que puede un administrador, y además **crear**, **eliminar** y **cambiar el rol** de las cuentas |

El **propietario** es el administrador creado al instalar 4dom. Lleva la marca *Propietario*, y
solo él puede modificar esa cuenta. Tu propia cuenta lleva la marca *tú*.

## Crear una cuenta (propietario)

Haz clic en **Nuevo usuario**, arriba a la derecha de la página, y rellena la ventana que se
abre:

| Campo                                  | Notas                                                                                |
| -------------------------------------- | ------------------------------------------------------------------------------------ |
| **Correo electrónico**                 | Obligatorio. Debe coincidir con la cuenta de Google de la persona para entrar con Google |
| **Nombre**                             | Obligatorio. Se muestra en el menú de la cuenta y en la lista                        |
| **Nombre de usuario** (opcional)       | De 3 a 50 letras, cifras, puntos, guiones o guiones bajos; se guarda en minúsculas   |
| **Rol**                                | *Usuario* o *Administrador*                                                          |
| **Contraseña** (opcional)              | Al menos 8 caracteres. Déjala vacía para una cuenta solo con Google                  |

![La ventana Nuevo usuario](../screenshots/es/11-new-user.png)

Haz clic en **Crear cuenta** y avisa a la persona de que ya puede iniciar sesión. Con Google no
hace falta nada más: su primer inicio de sesión vincula la identidad de Google con la cuenta.

El idioma de la interfaz lo elige cada persona en el menú de idioma de la barra superior; se
guarda en su cuenta.

## Modificar una cuenta

En la lista:

- **Rol**: elige *Usuario* o *Administrador* (solo el propietario).
- **Activa**: apaga el interruptor para **bloquear** una cuenta. La persona ya no puede iniciar
  sesión, y las partidas que posee, con sus vídeos, quedan ocultas para todos salvo los
  administradores. Las personas con quienes las compartía también pierden el acceso, y las
  valoraciones de esas partidas y vídeos dejan de contar, también para sus editores. No se borra
  nada: vuelve a encenderlo y todo vuelve a estar como antes. Las
  partidas que solo edita siguen donde están, y las valoraciones que dio siguen contando. Los
  administradores no se pueden bloquear: primero cambia su rol a *Usuario* (solo el
  propietario).
- **Contraseña**: indica si la cuenta tiene contraseña (*Definida*) o no (*Sin contraseña*).
- **Último acceso**: cuándo inició sesión la persona por última vez, desde qué dirección IP y,
  aproximadamente, desde dónde (ciudad, región y país), o *Nunca*. Solo lo ven los
  administradores; la persona no, y nunca aparece en los perfiles. Solo se guarda el último
  acceso.
- **Nombre**: solo lectura. Se puede cambiar con la API (`PATCH /api/admin/users/{id}`), pero
  todavía no desde la página.

El menú :material-dots-vertical: al final de la fila tiene las demás acciones. Cada una abre una
ventana pequeña:

- **Definir nombre de usuario** / **Cambiar nombre de usuario**: escribe el nuevo nombre de
  usuario y haz clic en **Guardar**.
- **Definir contraseña** / **Restablecer contraseña**: escribe la nueva contraseña (al menos 8
  caracteres) y haz clic en **Guardar**. Comunica a la persona su nueva contraseña.

No puedes bloquearte ni quitarte el rol de administrador a ti mismo.

## Moderación {#moderacion}

Los administradores ven todas las partidas y vídeos, en solo lectura, sin que nadie los añada:
**Todas las partidas**, en la página **Partidas**, las muestra todas. **Nunca cambian** una
partida: ni su preparación, ni las jugadas, el título, la descripción, la presentación, con
quién se comparte o sus vídeos. Moderan:

- **Despublicar una partida**: ábrela y haz clic en **Despublicar**. La partida pasa a ser
  privada; su propietario puede volver a publicarla.
- **Eliminar una partida**: en su menú :material-dots-vertical: de la página **Partidas**.
- **Despublicar o eliminar un vídeo**: en el menú del vídeo.
- **Revisar vídeos**: **Vídeos por revisar**, encima de las cuentas, muestra las peticiones de
  publicación de vídeos, las más antiguas primero. Mira cada una y haz clic en **Publicar**, o
  en **Rechazar** y escribe el motivo. En los dos casos se avisa al propietario de la partida.
  Consulta [Publicar un vídeo](../sharing/publish.md#publicar-un-video).
- **Bloquear a un usuario**: apaga **Activa** (ver arriba).

## De dónde salen los lugares {#de-donde-salen-los-lugares}

El lugar de un inicio de sesión sale de una base de datos de direcciones IP guardada en el
servidor ([DB-IP](https://db-ip.com) Lite, citada bajo la lista). La dirección nunca se envía a
otro servicio. Es aproximado, a menudo la ciudad del proveedor de internet, y queda vacío para
redes locales o cuando el servidor no tiene esa base de datos.

## Eliminar una cuenta (propietario)

En el menú :material-dots-vertical:, elige **Eliminar** y confirma con **Eliminar**.
**También se eliminan todas las partidas de esa cuenta.** Para conservar las partidas,
bloquea la cuenta en su lugar.
