"use client";

import { useState } from "react";

type RoleOption = { code: string; name: string };

/**
 * Checkboxes de roles con "Administrador del hotel" como rol maestro:
 * - Si está tildado, todos los demás roles quedan tildados y deshabilitados
 *   (el administrador ya incluye todos los permisos; solo se guarda ese rol).
 * - Si se destilda, los demás quedan como estaban y se pueden ajustar a mano.
 * La asignación inicial con hotel_admin se muestra como todos tildados.
 */
export function RoleCheckboxes({
  roles,
  initialSelected,
  name = "roleCodes",
  canAssignAdmin = true,
}: {
  roles: RoleOption[];
  initialSelected: string[];
  name?: string;
  /** Solo un Administrador del hotel (o de plataforma) puede asignar el rol Administrador. */
  canAssignAdmin?: boolean;
}) {
  const allCodes = roles.map((r) => r.code);
  const startsAsAdmin = initialSelected.includes("hotel_admin");
  const [adminOn, setAdminOn] = useState(startsAsAdmin);
  const [selected, setSelected] = useState<string[]>(
    startsAsAdmin ? allCodes : initialSelected,
  );

  function toggleAdmin(checked: boolean) {
    setAdminOn(checked);
    if (checked) setSelected(allCodes);
  }

  function toggleRole(code: string, checked: boolean) {
    setSelected((prev) =>
      checked ? [...prev, code] : prev.filter((c) => c !== code),
    );
  }

  return (
    <div className="flex flex-wrap gap-2 rounded-lg border border-stone-300 p-2">
      {roles.map((role) => {
        const isAdmin = role.code === "hotel_admin";
        return (
          <label key={role.code} className="flex items-center gap-1.5 text-xs">
            <input
              type="checkbox"
              name={name}
              value={role.code}
              checked={isAdmin ? adminOn : selected.includes(role.code)}
              disabled={(!isAdmin && adminOn) || (isAdmin && !canAssignAdmin)}
              onChange={(e) =>
                isAdmin ? toggleAdmin(e.target.checked) : toggleRole(role.code, e.target.checked)
              }
              className="accent-stone-900"
            />
            {role.name}
            {isAdmin ? (
              <span className="text-stone-400">
                {canAssignAdmin ? "(incluye todos)" : "(solo administradores)"}
              </span>
            ) : null}
          </label>
        );
      })}
    </div>
  );
}
