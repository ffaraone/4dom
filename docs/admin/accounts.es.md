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

El **propietario** es el administrador creado al instalar 4dom. Lleva la marca *propietario*, y
solo él puede modificar esa cuenta.

## Crear una cuenta (propietario)

Rellena el formulario de la parte superior de la página:

| Campo                                  | Notas                                                                                |
| -------------------------------------- | ------------------------------------------------------------------------------------ |
| **correo electrónico**                 | Obligatorio. Debe coincidir con la cuenta de Google de la persona para entrar con Google |
| **nombre de usuario** (opcional)       | De 3 a 50 letras, cifras, puntos, guiones o guiones bajos; se guarda en minúsculas   |
| **nombre**                             | Se muestra en la barra superior y en la lista                                        |
| **rol**                                | `usuario` o `administrador`                                                          |
| **contraseña** (opcional)              | Al menos 8 caracteres. Déjala vacía para una cuenta solo con Google                  |

Haz clic en **Crear cuenta** y avisa a la persona de que ya puede iniciar sesión. Con Google no
hace falta nada más: su primer inicio de sesión vincula la identidad de Google con la cuenta.

El idioma de la interfaz lo elige cada persona con el selector de la barra superior; se guarda
en su cuenta.

## Modificar una cuenta

En la lista:

- **Nombre de usuario**: haz clic en el valor (o en **definir**) para cambiarlo.
- **Nombre**: solo lectura. Se puede cambiar con la API (`PATCH /api/admin/users/{id}`), pero
  todavía no desde la página.
- **Rol**: elige `usuario` o `administrador` (solo el propietario).
- **Activa**: desmárcala para **desactivar** una cuenta. La persona ya no puede iniciar sesión,
  pero sus partidas se conservan. Vuelve a marcarla para reactivar la cuenta.
- **Contraseña**: **definir** o **restablecer** una contraseña.

No puedes desactivarte ni quitarte el rol de administrador a ti mismo.

## Eliminar una cuenta (propietario)

Haz clic en **eliminar** y confirma. **También se eliminan todas las partidas de esa cuenta.**
Para conservar las partidas, desactiva la cuenta en su lugar.
