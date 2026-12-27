import assert from 'node:assert/strict'
import test from 'node:test'
import { clipRows, type VideoInfo } from '../src/video.ts'

const v = (file: string, more: Partial<VideoInfo> = {}): VideoInfo => ({ file: `영상/a/${file}`, poster: '', seconds: 1, size: 1, ...more })
const s = (file: string) => v(file, { tall: true })
const d = (file: string) => v(file, { tall: true, drawn: true })

test('원본과 그림체는 한 줄, 짝이 없으면 따로', () => {
  assert.deepEqual(clipRows([v('a.mp4'), s('a-s1.mp4')]), [[0], [1]])
  assert.deepEqual(clipRows([v('a.mp4'), s('a-s1.mp4'), d('a-s1d.mp4')]), [[0], [1, 2]])
  assert.deepEqual(clipRows([s('a-s1.mp4'), s('a-s2.mp4'), d('a-s1d.mp4'), d('a-s2d.mp4')]), [[0, 2], [1, 3]]) // 목록에서는 그림체가 뒤에 있다
  assert.deepEqual(clipRows([s('a-s1.mp4'), d('a-s2d.mp4')]), [[0], [1]]) // 다른 쇼츠의 그림체와 묶지 않는다
  assert.deepEqual(clipRows([d('a-s1d.mp4')]), [[0]])
})
