INSERT INTO asistencia (sesion_id, alumno_id, estado, origen, foto_marcacion, puntaje_facial,minutos_tardanza)
       VALUES (:p1, :p2, :p5, 'qr_dinamico', :p3, :p4, :p6)
       ON CONFLICT (sesion_id, alumno_id) DO NOTHING RETURNING id, registrado_en
