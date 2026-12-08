# Gestionar cuentas

Los administradores ven un enlace **Administración** en la barra superior. Abre la lista de
cuentas.

![La administración](../screenshots/es/08-backoffice.png)

## Roles

| Rol                                 | Puede                                                                                         |
| ----------------------------------- | --------------------------------------------------------------------------------------------- |
| **usuario**                         | crear, modificar y eliminar **sus propias** partidas                                          |
| **administrador**                   | todo lo que puede un usuario, y además ver y modificar **todas** las partidas y ayudar con las cuentas |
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
- **Activa**: apaga el interruptor para **desactivar** una cuenta. La persona ya no puede
  iniciar sesión, pero sus partidas se conservan. Vuelve a encenderlo para reactivar la cuenta.
- **Contraseña**: indica si la cuenta tiene contraseña (*Definida*) o no (*Sin contraseña*).
- **Nombre**: solo lectura. Se puede cambiar con la API (`PATCH /api/admin/users/{id}`), pero
  todavía no desde la página.

El menú :material-dots-vertical: al final de la fila tiene las demás acciones. Cada una abre una
ventana pequeña:

- **Definir nombre de usuario** / **Cambiar nombre de usuario**: escribe el nuevo nombre de
  usuario y haz clic en **Guardar**.
- **Definir contraseña** / **Restablecer contraseña**: escribe la nueva contraseña (al menos 8
  caracteres) y haz clic en **Guardar**. Comunica a la persona su nueva contraseña.

No puedes desactivarte ni quitarte el rol de administrador a ti mismo.

## Eliminar una cuenta (propietario)

En el menú :material-dots-vertical:, elige **Eliminar** y confirma con **Eliminar**.
**También se eliminan todas las partidas de esa cuenta.** Para conservar las partidas,
desactiva la cuenta en su lugar.
