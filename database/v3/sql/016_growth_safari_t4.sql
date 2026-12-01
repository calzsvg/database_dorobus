-- 016. 사파리 평가 사전 보완: 벨트 방향만 바꾸는 확인 방법(T4)
-- 페르소나 실험에서 "이제 벨트 방향만 동물 쪽으로 바꿔 볼게"가 사전에 맞는 확인 방법이 없어 검수 대상(uncertain)으로 빠졌다.
-- 사파리 작업대의 두 번째 시험(먹이 배달)은 먹이 상자 위치와 벨트 방향을 함께 보므로, 한 가지만 바꿔 확인하는 방법이 두 개 있다.
BEGIN;
INSERT INTO dorobus.eval_tests (content_version_id, test_code, label, is_controlled, game_test_key, changed_controls)
VALUES ('b880aae0-c8e6-55cc-8ac2-b04cd94173c3', 'T4', '벨트 방향만 동물 구역 쪽으로 바꾸고 먹이 배달을 다시 해 본다', true, 'feed_delivery', ARRAY['direction'])
ON CONFLICT (content_version_id, test_code) DO NOTHING;
COMMIT;
