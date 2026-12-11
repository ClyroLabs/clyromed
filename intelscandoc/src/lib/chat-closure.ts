import { z } from "zod";

export const closureReasonSchema = z.string().trim().min(1, "Informe o motivo do encerramento.").max(2000, "O motivo deve ter até 2000 caracteres.");