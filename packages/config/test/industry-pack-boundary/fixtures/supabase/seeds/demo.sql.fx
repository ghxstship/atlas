-- seed: a backline row is not read
insert into app.projects (name, event_type_id) values ('Rehearsal night', null);
select app.projects.event_scale from app.projects;
create function app.demo() returns void language sql as $$ select 'Catering'::text, 'the backline list'::text $$;
insert into app.notes (body) values ('it''s the green room');
