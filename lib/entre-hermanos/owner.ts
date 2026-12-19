/** Administrador principal: la base de datos lo protege (nadie lo elimina ni le quita el rol); aquí solo se esconden los botones. */
export const OWNER_EMAIL = 'videoalianzaoasis@gmail.com';
export const isOwnerEmail = (email?: string | null) => !!email && email.trim().toLowerCase() === OWNER_EMAIL;
