#!/bin/zsh
# 販売ページ用に、級ごとのアプリの画面を4枚撮る（手元サーバー localhost:8000 を先に起動）
# 使い方: ./shop_shots.sh p2   → ~/study-game/eiken/p2/img/1_today.jpg 〜 4_test.jpg
g=$1; U=http://localhost:8000/eiken-$g/; D=~/study-game/eiken/$g/img; mkdir -p $D
SK="document.querySelector('.gskip')?.click(); document.querySelector('#btnInstall')?.remove()"
python3 cdp_shot.py $D/1_today.jpg $U "$SK" &
python3 cdp_shot.py $D/2_card.jpg $U "$SK" "document.querySelector('#stCards').click()" &
wait
python3 cdp_shot.py $D/3_lesson.jpg $U "$SK" "openLesson(plan(0).ids,4)" &
python3 cdp_shot.py $D/4_test.jpg $U "$SK" "startDayTest(0)" &
wait
