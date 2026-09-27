/** Demo UI flag; SQL in supabase/demo/ enforces credential and Storage limits. */

export interface DemoAccount {
  email: string
  password: string
  name: string
  blurb: string
}

/** Published member and viewer credentials; the admin account stays private. */
export const DEMO_ACCOUNTS: readonly DemoAccount[] = [
  {
    email: "bruno@ejemplo.com",
    password: "demo-1234",
    name: "Bruno Ferrari",
    blurb: "Miembro: puede crear, editar y borrar sus propios registros.",
  },
  {
    email: "clara@ejemplo.com",
    password: "demo-1234",
    name: "Clara Medina",
    blurb: "Espectadora: sólo lectura, no puede modificar nada.",
  },
]

export function isDemoMode(): boolean {
  return process.env.NEXT_PUBLIC_DEMO_MODE === "true"
}
