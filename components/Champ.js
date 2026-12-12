import { useId } from "react";

export default function Champ({ as: Controle = "input", label, erreur, complement, ...props }) {
  const id = useId();
  const erreurId = `${id}-erreur`;

  return (
    <div>
      <label htmlFor={id} className="mb-1 block text-sm text-gray-400">{label}</label>
      <Controle
        {...props}
        id={id}
        aria-invalid={erreur ? true : undefined}
        aria-describedby={erreur ? erreurId : undefined}
        className="input-konect"
      />
      {complement}
      {erreur && <p id={erreurId} className="mt-1 text-sm text-red-400">{erreur}</p>}
    </div>
  );
}
